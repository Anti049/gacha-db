// The four channels. Each takes a ready Alert; failures throw so the notifier can log them per channel.
import nodemailer from 'nodemailer';
import { sendNotification, setVapidDetails } from 'web-push';
import type { Alert } from './types';

/** Discord webhook: one embed per alert. A 429 carries retry_after (seconds): wait once and retry. */
export async function sendDiscord(url: string, a: Alert, retried = false): Promise<void> {
	const res = await fetch(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			username: 'Gacha Planner',
			embeds: [
				{
					title: a.title,
					description: a.body,
					url: a.url,
					color: 0xd4f34a,
					...(a.imageUrl ? { thumbnail: { url: a.imageUrl } } : {}),
					timestamp: a.at,
				},
			],
		}),
	});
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
	const esc = (s: string) =>
		s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
	await transport.sendMail({
		from: process.env.SMTP_FROM ?? 'Gacha Planner <gacha-planner@localhost>',
		to,
		subject: a.title,
		text: `${a.body}${a.url ? `\n\n${a.url}` : ''}`,
		html: `<h2 style="font-family:sans-serif">${esc(a.title)}</h2><p style="font-family:sans-serif;white-space:pre-line">${esc(a.body)}</p>${a.url ? `<p><a href="${esc(a.url)}">Open in Gacha Planner</a></p>` : ''}`,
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
