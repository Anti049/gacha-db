// Settings: data sources (health, last run, sync now), beta data, profiles, automation, income sources,
// and the iCal link. Everything here writes profile settings or profiles; the worker reads them.

import { readAiConfig, usageThisMonth, writeAiConfig } from '@gp/ai';
import { ALERT_TYPES, type AlertType, CHANNELS, type Channel } from '@gp/core';
import { getDb, t } from '@gp/db';
import { open, seal } from '@gp/db/secrets';
import { ZZZ_RECURRING } from '@gp/engine';
import { fail, redirect } from '@sveltejs/kit';
import { and, desc, eq, like } from 'drizzle-orm';
import { aiOffReason } from '#lib/server/ai.ts';
import { createUser } from '#lib/server/auth.ts';
import { readSettings, updateSettings } from '#lib/server/cache.ts';
import { runJob } from '#lib/server/worker.ts';
import { VAPID_PUBLIC_KEY, WORKER_TOKEN, WORKER_URL } from '$app/env/private';
import type { Actions, PageServerLoad } from './$types';

/** The profile's alert channel setup, stored sealed in settings.alertChannels. */
async function readChannels(
	settings: Record<string, unknown>,
): Promise<{ discordWebhook?: string; email?: string }> {
	if (typeof settings.alertChannels !== 'string') return {};
	return open<{ discordWebhook?: string; email?: string }>(
		Buffer.from(settings.alertChannels, 'base64'),
	).catch(() => ({}));
}

export const load: PageServerLoad = async ({ locals }) => {
	const db = getDb();
	const jobs = db
		.select()
		.from(t.jobs)
		.where(like(t.jobs.name, 'job:%'))
		.orderBy(desc(t.jobs.id))
		.limit(500)
		.all();
	const lastJob = new Map<string, (typeof jobs)[number]>();
	for (const j of jobs) if (!lastJob.has(j.name)) lastJob.set(j.name, j);
	const settings = readSettings(locals.profileId);
	const rules = db.select().from(t.alertRules).where(eq(t.alertRules.profileId, locals.profileId)).all();
	const channels = await readChannels(settings);
	return {
		title: 'Settings',
		sources: db.select().from(t.sourceHealth).all(),
		jobs: [...lastJob.values()].map((j) => ({
			name: j.name.slice(4),
			status: j.status,
			finishedAt: j.finishedAt,
			error: j.error,
		})),
		profiles: db
			.select({ id: t.profiles.id, name: t.profiles.name })
			.from(t.profiles)
			.where(eq(t.profiles.ownerUserId, locals.user?.id ?? -1))
			.all(),
		user: locals.user,
		users:
			locals.user?.role === 'admin'
				? db.select({ id: t.users.id, name: t.users.name, role: t.users.role }).from(t.users).all()
				: [],
		settings: {
			beta: settings.beta === true,
			autoRedeem: settings.autoRedeem !== false,
			mimo: settings.mimo === true,
			icalToken: (settings.icalToken as string | undefined) ?? null,
			income: ((settings.income as { enabled?: string[] } | undefined)?.enabled ??
				ZZZ_RECURRING.filter((s) => s.enabledByDefault).map((s) => s.id)) as string[],
		},
		recurring: ZZZ_RECURRING,
		// Admin alert types (sources, gaps, reviews) are listed only for admins.
		alerts: Object.entries(ALERT_TYPES)
			.filter(([type]) => !type.startsWith('admin.') || locals.user?.role === 'admin')
			.map(([type, def]) => {
				const rule = rules.find((r) => r.eventType === type);
				return {
					type,
					label: def.label,
					channels: rule ? (rule.enabled ? (rule.channels as Channel[]) : []) : [...def.channels],
				};
			}),
		channels: {
			// The webhook is a secret: show only whether one is set.
			discord: !!channels.discordWebhook,
			adminDiscord: !!(channels as { adminDiscordWebhook?: string }).adminDiscordWebhook,
			email: channels.email ?? '',
			mqtt: settings.mqtt === true,
		},
		vapidPublicKey: VAPID_PUBLIC_KEY || null,
		pushCount: db
			.select()
			.from(t.pushSubscriptions)
			.where(eq(t.pushSubscriptions.profileId, locals.profileId))
			.all().length,
		// Phase 9.2: AI assist settings and this month's usage (admins only).
		ai:
			locals.user?.role === 'admin'
				? {
						config: readAiConfig(db),
						usage: usageThisMonth(db),
						off: aiOffReason(),
						hasKey: Boolean(process.env.ANTHROPIC_API_KEY),
						envOllama: process.env.OLLAMA_URL ?? '',
					}
				: null,
	};
};

const PROFILE_COOKIE = 'gp_profile';
export const actions: Actions = {
	/** Turns one channel on or off for one alert type (writes that type's alert_rules row). */
	alertRule: async ({ request, locals }) => {
		const f = await request.formData();
		const type = String(f.get('type')) as AlertType;
		const channel = String(f.get('channel')) as Channel;
		if (!(type in ALERT_TYPES) || !CHANNELS.includes(channel))
			return fail(400, { error: 'Unknown alert or channel' });
		const db = getDb();
		const where = and(eq(t.alertRules.profileId, locals.profileId), eq(t.alertRules.eventType, type));
		const rule = db.select().from(t.alertRules).where(where).get();
		const cur = new Set<Channel>(rule ? (rule.channels as Channel[]) : ALERT_TYPES[type].channels);
		if (cur.has(channel)) cur.delete(channel);
		else cur.add(channel);
		if (rule)
			db.update(t.alertRules)
				.set({ channels: [...cur], enabled: true })
				.where(where)
				.run();
		else
			db.insert(t.alertRules)
				.values({ profileId: locals.profileId, eventType: type, channels: [...cur], enabled: true })
				.run();
		return { ok: true };
	},
	/** Saves the channel setup. Blank webhook keeps the current one; "-" clears it. */
	channels: async ({ request, locals }) => {
		const f = await request.formData();
		const webhook = String(f.get('discordWebhook') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		if (webhook && webhook !== '-' && !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(webhook))
			return fail(400, { error: 'That is not a Discord webhook URL' });
		if (email && !/^[^@\s]+@[^@\s]+$/.test(email))
			return fail(400, { error: 'That is not an email address' });
		// Admins can send admin.* alerts (sources, gaps, reviews) to a separate webhook (Phase 8.10).
		const adminHook = locals.user?.role === 'admin' ? String(f.get('adminDiscordWebhook') ?? '').trim() : '';
		if (
			adminHook &&
			adminHook !== '-' &&
			!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(adminHook)
		)
			return fail(400, { error: 'The admin webhook is not a Discord webhook URL' });
		const current = (await readChannels(readSettings(locals.profileId))) as {
			discordWebhook?: string;
			adminDiscordWebhook?: string;
		};
		const keepAdmin = adminHook === '-' ? undefined : adminHook || current.adminDiscordWebhook;
		const next = {
			...(webhook === '-' ? {} : { discordWebhook: webhook || current.discordWebhook }),
			...(keepAdmin ? { adminDiscordWebhook: keepAdmin } : {}),
			...(email ? { email } : {}),
		};
		const sealed = Buffer.from(await seal(next)).toString('base64');
		updateSettings(locals.profileId, (s) => {
			s.alertChannels = sealed;
			s.mqtt = f.get('mqtt') === 'on';
		});
		return { ok: true };
	},
	/** Asks the worker to send a test alert on every configured channel. */
	testAlert: async ({ locals }) => {
		const res = await fetch(`${WORKER_URL}/test-alert/${locals.profileId}`, {
			method: 'POST',
			headers: { authorization: `Bearer ${WORKER_TOKEN}` },
			signal: AbortSignal.timeout(30_000),
		}).catch(() => null);
		const body = (await res?.json().catch(() => null)) as { sent?: string[] } | null;
		return { tested: body?.sent ?? null };
	},
	toggle: async ({ request, locals }) => {
		const key = String((await request.formData()).get('key'));
		if (!['beta', 'autoRedeem', 'mimo'].includes(key)) return fail(400, { error: 'Unknown setting' });
		updateSettings(locals.profileId, (s) => {
			// autoRedeem defaults to on, the others to off.
			const cur = key === 'autoRedeem' ? s[key] !== false : s[key] === true;
			s[key] = !cur;
		});
		return { ok: true };
	},
	income: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		if (!ZZZ_RECURRING.some((r) => r.id === id)) return fail(400, { error: 'Unknown income source' });
		updateSettings(locals.profileId, (s) => {
			const cur = new Set(
				(s.income as { enabled?: string[] } | undefined)?.enabled ??
					ZZZ_RECURRING.filter((r) => r.enabledByDefault).map((r) => r.id),
			);
			if (cur.has(id)) cur.delete(id);
			else cur.add(id);
			s.income = { enabled: [...cur] };
		});
		await runJob('engine');
		return { ok: true };
	},
	ical: async ({ locals }) => {
		// A new random token replaces the old one, so a leaked link can be revoked.
		const token = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
		updateSettings(locals.profileId, (s) => {
			s.icalToken = token;
		});
		return { ok: true };
	},
	addProfile: async ({ request, cookies, locals }) => {
		const name = String((await request.formData()).get('name') ?? '')
			.trim()
			.slice(0, 40);
		if (!name) return fail(400, { error: 'A profile needs a name' });
		const p = getDb()
			.insert(t.profiles)
			.values({ name, settings: {}, ownerUserId: locals.user?.id ?? null })
			.returning({ id: t.profiles.id })
			.get();
		cookies.set(PROFILE_COOKIE, String(p.id), {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24 * 365,
		});
		return { ok: true };
	},
	rename: async ({ request, locals }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '')
			.trim()
			.slice(0, 40);
		if (!name) return fail(400, { error: 'A profile needs a name' });
		// Only your own profiles.
		getDb()
			.update(t.profiles)
			.set({ name })
			.where(and(eq(t.profiles.id, Number(f.get('id'))), eq(t.profiles.ownerUserId, locals.user?.id ?? -1)))
			.run();
		return { ok: true };
	},
	switchProfile: async ({ request, cookies, locals }) => {
		const id = Number((await request.formData()).get('id'));
		const own = getDb()
			.select()
			.from(t.profiles)
			.where(and(eq(t.profiles.id, id), eq(t.profiles.ownerUserId, locals.user?.id ?? -1)))
			.get();
		if (!own) return fail(404, { error: 'No such profile' });
		cookies.set(PROFILE_COOKIE, String(id), {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24 * 365,
		});
		redirect(303, request.headers.get('referer') ?? '/');
	},
	/** Admins add household members (each gets their own profiles on first sign-in). */
	/** AI assist provider, models, Ollama URL and monthly token budget (the API key stays in .env). */
	ai: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') return fail(403, { error: 'Admins only' });
		const f = await request.formData();
		const provider = String(f.get('provider'));
		if (!['claude', 'ollama', 'off'].includes(provider)) return fail(400, { error: 'Unknown provider' });
		const str = (k: string) =>
			String(f.get(k) ?? '')
				.trim()
				.slice(0, 200);
		const budget = Number(f.get('monthlyTokens'));
		const url = str('ollamaUrl');
		if (url && !/^https?:\/\//.test(url))
			return fail(400, { error: 'The Ollama URL starts with http:// or https://' });
		writeAiConfig(getDb(), {
			provider: provider as 'claude' | 'ollama' | 'off',
			...(str('claudeSmall') ? { claudeSmall: str('claudeSmall') } : {}),
			...(str('claudeLarge') ? { claudeLarge: str('claudeLarge') } : {}),
			...(str('ollamaModel') ? { ollamaModel: str('ollamaModel') } : {}),
			ollamaUrl: url,
			monthlyTokens: Number.isFinite(budget) && budget >= 0 ? Math.round(budget) : 2_000_000,
		});
		return { ok: true };
	},
	addUser: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') return fail(403, { error: 'Admins only' });
		const f = await request.formData();
		try {
			await createUser(
				String(f.get('name') ?? ''),
				String(f.get('password') ?? ''),
				f.get('admin') === 'on' ? 'admin' : 'member',
			);
		} catch (e) {
			return fail(400, {
				error: e instanceof Error ? e.message : 'Could not add that user (is the name taken?)',
			});
		}
		return { ok: true };
	},
	setRole: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') return fail(403, { error: 'Admins only' });
		const f = await request.formData();
		const id = Number(f.get('id'));
		const role = String(f.get('role'));
		if (!['admin', 'member'].includes(role)) return fail(400, { error: 'Unknown role' });
		if (id === locals.user.id) return fail(400, { error: 'You cannot change your own role' });
		getDb().update(t.users).set({ role }).where(eq(t.users.id, id)).run();
		return { ok: true };
	},
};
