// The four channels. Each takes a ready Alert; failures throw so the notifier can log them per channel.
import { DailiesClient, dailiesConfigured } from '@gp/server';
import nodemailer from 'nodemailer';
import { sendNotification, setVapidDetails } from 'web-push';
import type { Alert } from './types';

/**
 * The bytes of an alert's attachment, or null when there is none or it cannot be fetched (the alert is
 * still sent, just without the picture).
 */
export async function attachmentBytes(a: Alert): Promise<{ name: string; bytes: Uint8Array } | null> {
	if (a.attachment?.kind !== 'dailies-screenshot' || !dailiesConfigured()) return null;
	try {
		return {
			name: a.attachment.name,
			bytes: await new DailiesClient().screenshot(a.attachment.runId, a.attachment.name),
		};
	} catch {
		return null;
	}
}

/** Discord webhook: one embed per alert. A 429 carries retry_after (seconds): wait once and retry. */
export async function sendDiscord(url: string, a: Alert, retried = false): Promise<void> {
	const file = await attachmentBytes(a);
	const payload = {
		username: 'Gacha Planner',
		embeds: [
			{
				title: a.title,
				description: a.body,
				url: a.url,
				color: 0xd4f34a,
				...(a.imageUrl ? { thumbnail: { url: a.imageUrl } } : {}),
				// An attached screenshot shows full width inside the embed.
				...(file ? { image: { url: `attachment://${file.name}` } } : {}),
				timestamp: a.at,
			},
		],
	};
	let body: string | FormData = JSON.stringify(payload);
	const headers: Record<string, string> = { 'content-type': 'application/json' };
	if (file) {
		// Discord's multipart form: the JSON in payload_json, the file in files[0].
		const form = new FormData();
		form.append('payload_json', JSON.stringify(payload));
		form.append(
			'files[0]',
			new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }),
			file.name,
		);
		body = form;
		delete headers['content-type'];
	}
	const res = await fetch(url, { method: 'POST', headers, body });
	if (res.status === 429 && !retried) {
		await Bun.sleep(
			(((await res.json().catch(() => ({}))) as { retry_after?: number }).retry_after ?? 2) * 1000,
		);
		return sendDiscord(url, a, true);
	}
	if (!res.ok) throw new Error(`Discord ${res.status}`);
}

let transport: ReturnType<typeof nodemailer.createTransport> | undefined;
/** Email over SMTP_URL (Gmail: an app password with 2-step verification on). HTML plus a plain-text part. */
export async function sendEmail(to: string, a: Alert): Promise<void> {
	if (!process.env.SMTP_URL) throw new Error('SMTP_URL is not set');
	transport ??= nodemailer.createTransport(process.env.SMTP_URL);
	const file = await attachmentBytes(a);
	const esc = (s: string) =>
		s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
	await transport.sendMail({
		from: process.env.SMTP_FROM ?? 'Gacha Planner <gacha-planner@localhost>',
		to,
		subject: a.title,
		text: `${a.body}${a.url ? `\n\n${a.url}` : ''}`,
		html: `<h2 style="font-family:sans-serif">${esc(a.title)}</h2><p style="font-family:sans-serif;white-space:pre-line">${esc(a.body)}</p>${a.url ? `<p><a href="${esc(a.url)}">Open in Gacha Planner</a></p>` : ''}`,
		...(file
			? { attachments: [{ filename: file.name, content: Buffer.from(file.bytes), contentType: 'image/png' }] }
			: {}),
	});
}

let vapidSet = false;
/** Browser push. Returns 'gone' when the subscription no longer exists (404/410), so it can be deleted. */
export async function sendPush(
	sub: { endpoint: string; keys: { p256dh: string; auth: string } },
	a: Alert,
): Promise<'ok' | 'gone'> {
	const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
	if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) throw new Error('VAPID keys are not set');
	if (!vapidSet) {
		setVapidDetails(VAPID_SUBJECT ?? 'mailto:admin@localhost', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
		vapidSet = true;
	}
	try {
		await sendNotification(sub, JSON.stringify(a));
		return 'ok';
	} catch (e) {
		const status = (e as { statusCode?: number }).statusCode;
		if (status === 404 || status === 410) return 'gone';
		throw e;
	}
}
