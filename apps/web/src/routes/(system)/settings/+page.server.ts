// Settings: data sources (health, last run, sync now), beta data, profiles, automation, income sources,
// and the iCal link. Everything here writes profile settings or profiles; the worker reads them.

import { readAiConfig, usageThisMonth, writeAiConfig } from '@gp/ai';
import { ALERT_TYPES, type AlertType, CHANNELS, type Channel } from '@gp/core';
import { getDb, t } from '@gp/db';
import { seal } from '@gp/db/secrets';
import { ZZZ_RECURRING } from '@gp/engine';
import { fail, redirect } from '@sveltejs/kit';
import { and, desc, eq, isNull, like } from 'drizzle-orm';
import QRCode from 'qrcode';
import { aiOffReason } from '#lib/server/ai.ts';
import { createPairingCode, listDevices, removeDevice } from '#lib/server/app-api.ts';
import { createUser } from '#lib/server/auth.ts';
import { BackupError, importProfile } from '#lib/server/backup.ts';
import { readSettings, updateSettings } from '#lib/server/cache.ts';
import { readChannels } from '#lib/server/channels.ts';
import { bytes, storage, workerProblems } from '#lib/server/ops.ts';
import { runJob } from '#lib/server/worker.ts';
import { PUBLIC_BASE_URL, VAPID_PUBLIC_KEY, WORKER_TOKEN, WORKER_URL } from '$app/env/private';
import type { Actions, PageServerLoad } from './$types';

/** Settings → Data sources rows (mockup wording): source id, name, what it feeds. */
const SOURCE_INFO: [string, string, string][] = [
	['enka-store', 'Enka.Network store', 'Agents, W-Engines, icons'],
	['hoyowiki', 'HoYoWiki', 'Factions, Additional Abilities, materials, Bangboo'],
	['hoyolab-news', 'HoYoLAB news', 'Banners, announcements, events'],
	['ocr', 'Event images (OCR)', 'Polychrome amounts'],
	['zzz-build', 'zzz-build', 'Tiers, team usage, builds, endgame stages'],
	['hoyo-codes', 'Code lists', 'Redemption codes'],
	['ennead', 'Code lists (second source)', 'Redemption codes'],
];

/** Jobs "Sync all now" starts (the scheduled data jobs; maintenance stays on its own schedule). */
const SYNC_ALL = ['news', 'codes', 'meta', 'static', 'notes', 'roster', 'endgame'];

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
		// Phase 13.2: the install itself — database size, newest backup, worker problems.
		ops: (() => {
			const s = storage();
			return { db: bytes(s.dbBytes), lastBackup: s.lastBackup?.at ?? null };
		})(),
		workerProblems: await workerProblems(WORKER_URL),
		// Phase 12B: the user's installed apps (Settings → Devices).
		devices: locals.user ? listDevices(locals.user.id) : [],
		sources: (() => {
			const health = db.select().from(t.sourceHealth).all();
			const fallbacks = db
				.select({ id: t.manualEntries.id })
				.from(t.manualEntries)
				.where(and(eq(t.manualEntries.mode, 'fallback'), isNull(t.manualEntries.retiredAt)))
				.all().length;
			return SOURCE_INFO.map(([id, name, usedFor]) => {
				const h = health.find((x) => x.source === id);
				const status = !h
					? { text: 'Not run yet', tone: 'muted' }
					: h.status === 'ok'
						? { text: 'OK', tone: 'ok' }
						: h.status === 'blocked'
							? { text: 'Blocked', tone: 'bad' }
							: {
									text: `Failing ${h.failures} run${h.failures === 1 ? '' : 's'}${fallbacks ? ' · fallbacks in use' : ''}`,
									tone: 'bad',
								};
				return { id, name, usedFor, lastOk: h?.lastOk ?? null, ...status };
			});
		})(),
		account: (() => {
			const roster = [...lastJob.values()].find((j) => j.name === 'job:roster');
			return {
				linked: Boolean(db.select().from(t.accounts).where(eq(t.accounts.profileId, locals.profileId)).get()),
				lastOk: roster?.status === 'ok' ? roster.finishedAt : null,
				error: roster?.status === 'error',
			};
		})(),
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
			checkin: settings.checkin !== false,
			digest: settings.digest !== false,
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
				const channels = rule ? (rule.channels as Channel[]) : [...def.channels];
				return {
					type,
					label: def.label,
					hint: def.hint,
					enabled: rule ? rule.enabled && channels.length > 0 : def.channels.length > 0,
					channels,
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
		icalUrl: settings.icalToken
			? `${PUBLIC_BASE_URL.replace(/\/$/, '')}/api/ical/${settings.icalToken}`
			: null,
		profileInfo: db
			.select({ id: t.profiles.id, name: t.profiles.name })
			.from(t.profiles)
			.where(eq(t.profiles.ownerUserId, locals.user?.id ?? -1))
			.all()
			.map((p) => {
				const accts = db.select().from(t.accounts).where(eq(t.accounts.profileId, p.id)).all();
				const desc = accts.length
					? accts
							.map((a) =>
								a.provider === 'hoyolab' ? 'HoYoLAB' : a.provider === 'enka-uid' ? 'UID only' : a.provider,
							)
							.filter((v, i, a) => a.indexOf(v) === i)
							.join(' + ')
					: 'No accounts linked';
				return { ...p, desc };
			}),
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
	// Phase 12B: forget an installed app (its token stops working) and pair a phone by QR code.
	removeDevice: async ({ locals, request }) => {
		if (!locals.user) return fail(401, { error: 'Sign in first' });
		removeDevice(locals.user.id, Number((await request.formData()).get('id')));
		return { ok: true };
	},
	pair: async ({ locals, url }) => {
		if (!locals.user) return fail(401, { error: 'Sign in first' });
		const { code, expiresAt } = createPairingCode(locals.user.id, locals.profileId);
		// The address the phone opens: the public base (root host) when set, else the address in use.
		const base = PUBLIC_BASE_URL && !PUBLIC_BASE_URL.includes('localhost') ? PUBLIC_BASE_URL : url.origin;
		const link = `${base.replace(/\/$/, '')}/pair?code=${code}`;
		const svg = await QRCode.toString(link, {
			type: 'svg',
			margin: 1,
			color: { dark: '#0a0a0a', light: '#ffffff' },
		});
		return { pair: { svg, expiresAt } };
	},
	/** "Sync now" / "Sync all now": asks the worker to run every data job. */
	syncAll: async () => {
		await Promise.all(SYNC_ALL.map((j) => runJob(j)));
		return { synced: true };
	},
	/** Turns one alert type on (its default channels, or the ones chosen before) or off. */
	alertToggle: async ({ request, locals }) => {
		const type = String((await request.formData()).get('type')) as AlertType;
		if (!(type in ALERT_TYPES)) return fail(400, { error: 'Unknown alert' });
		if (type.startsWith('admin.') && locals.user?.role !== 'admin')
			return fail(403, { error: 'Admins only' });
		const db = getDb();
		const where = and(eq(t.alertRules.profileId, locals.profileId), eq(t.alertRules.eventType, type));
		const rule = db.select().from(t.alertRules).where(where).get();
		const defaults = [...ALERT_TYPES[type].channels] as Channel[];
		const enabledNow = rule ? rule.enabled && (rule.channels as Channel[]).length > 0 : defaults.length > 0;
		// Turning on an alert whose default is "no channels" picks Discord, the channel most alerts use.
		const channels =
			rule && (rule.channels as Channel[]).length
				? (rule.channels as Channel[])
				: defaults.length
					? defaults
					: (['discord'] as Channel[]);
		if (rule) db.update(t.alertRules).set({ enabled: !enabledNow, channels }).where(where).run();
		else
			db.insert(t.alertRules)
				.values({ profileId: locals.profileId, eventType: type, channels, enabled: !enabledNow })
				.run();
		return { ok: true };
	},
	/** Settings → Import backup: replaces this profile's own data (secrets kept). */
	importBackup: async ({ request, locals }) => {
		const file = (await request.formData()).get('file');
		if (!(file instanceof File) || !file.size) return fail(400, { error: 'Choose a backup file' });
		if (file.size > 20_000_000) return fail(400, { error: 'That file is too large for a backup' });
		try {
			const counts = importProfile(locals.profileId, JSON.parse(await file.text()));
			void runJob('engine');
			return { imported: counts };
		} catch (e) {
			return fail(400, {
				error: e instanceof BackupError ? e.message : 'That file is not a readable backup',
			});
		}
	},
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
		if (!['beta', 'autoRedeem', 'mimo', 'checkin', 'digest', 'mqtt'].includes(key))
			return fail(400, { error: 'Unknown setting' });
		updateSettings(locals.profileId, (s) => {
			// autoRedeem, check-in and the digest default to on; the others to off.
			const cur = ['autoRedeem', 'checkin', 'digest'].includes(key) ? s[key] !== false : s[key] === true;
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
