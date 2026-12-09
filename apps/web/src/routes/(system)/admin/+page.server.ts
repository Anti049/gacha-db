// Admin & data fixes (mockup Admin.dc.html): counts, failing sources, open data gaps with a link to the
// pre-filled form, gaps resolved lately, recent manual changes, and where admin alerts go. Also the
// synergy list importer: a pasted guide section becomes proposed rules in Team Builder's review queue.
import { getDb, t } from '@gp/db';
import { GROUP_POINTS, parseSynergyList, proposeSynergies } from '@gp/server';
import { and, desc, eq, gt, isNotNull, isNull } from 'drizzle-orm';
import { audit, isManualKind, requireAdmin } from '#lib/server/admin.ts';
import { readSettings } from '#lib/server/cache.ts';
import { readChannels } from '#lib/server/channels.ts';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

/** Source ids → the names people know them by (as on Settings). */
const SOURCE_NAMES: Record<string, string> = {
	'enka-store': 'Enka.Network store',
	hoyowiki: 'HoYoWiki',
	'hoyolab-news': 'HoYoLAB news',
	ocr: 'Event images (OCR)',
	'zzz-build': 'zzz-build',
	'hoyo-codes': 'Code lists',
	ennead: 'Code lists (second source)',
};
/** What breaks while a source is down (the "may go stale" line). */
const SOURCE_FEEDS: Record<string, string> = {
	'enka-store': 'agents and W-Engines',
	hoyowiki: 'factions, kits and the catalog',
	'hoyolab-news': 'banners, announcements and events',
	ocr: 'event Polychrome amounts',
	'zzz-build': 'tiers, team usage and builds',
	'hoyo-codes': 'redemption codes',
	ennead: 'redemption codes',
};
/** The job that re-runs each source ("Retry now"). */
const SOURCE_JOB: Record<string, string> = {
	'enka-store': 'static',
	hoyowiki: 'static',
	'hoyolab-news': 'news',
	ocr: 'ocr',
	'zzz-build': 'meta',
	'hoyo-codes': 'codes',
	ennead: 'codes',
};
/** A data gap's kind → the label on its pill and its button. */
const GAP_KIND: Record<string, [string, string]> = {
	banners: ['Banner', 'Fill in banner'],
	events: ['Event', 'Enter amount'],
	characters: ['Character', 'Add kit text'],
	weapons: ['W-Engine', 'Fill in W-Engine'],
	sources: ['Source', 'Open sources'],
};

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals.user);
	const db = getDb();
	const health = db.select().from(t.sourceHealth).all();
	const gaps = db
		.select()
		.from(t.dataGaps)
		.where(isNull(t.dataGaps.resolvedAt))
		.orderBy(desc(t.dataGaps.detectedAt))
		.all();
	const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
	const resolved = db
		.select()
		.from(t.dataGaps)
		.where(and(isNotNull(t.dataGaps.resolvedAt), gt(t.dataGaps.resolvedAt, dayAgo)))
		.orderBy(desc(t.dataGaps.resolvedAt))
		.limit(5)
		.all();
	const recovered = health.filter((h) => h.status === 'ok' && h.lastErrorAt && h.lastErrorAt > dayAgo);
	const edits = db
		.select({ a: t.auditLog, user: t.users.name })
		.from(t.auditLog)
		.leftJoin(t.users, eq(t.users.id, t.auditLog.userId))
		.orderBy(desc(t.auditLog.at))
		.limit(12)
		.all();
	const channels = await readChannels(readSettings(locals.profileId));
	return {
		title: 'Admin & data fixes',
		groupPoints: GROUP_POINTS,
		// For the synergy importer's agent picker (released agents with numeric game ids).
		agents: db
			.select({ id: t.characters.id, name: t.characters.name })
			.from(t.characters)
			.where(eq(t.characters.game, 'zzz'))
			.all()
			.filter((c) => /^\d+$/.test(c.id))
			.sort((a, b) => a.name.localeCompare(b.name)),
		counts: {
			failing: health.filter((h) => h.status !== 'ok').length,
			gaps: gaps.length,
			manual: db
				.select({ id: t.manualEntries.id })
				.from(t.manualEntries)
				.where(isNull(t.manualEntries.retiredAt))
				.all().length,
			healthy: health.filter((h) => h.status === 'ok' && !h.source.startsWith('manual-')).length,
		},
		failing: health
			.filter((h) => h.status !== 'ok')
			.map((h) => ({
				source: h.source,
				name: SOURCE_NAMES[h.source] ?? h.source,
				failures: h.failures,
				error: h.lastError,
				errorAt: h.lastErrorAt,
				lastOk: h.lastOk,
				feeds: SOURCE_FEEDS[h.source] ?? 'its data',
				job: SOURCE_JOB[h.source] ?? null,
			})),
		recovered: recovered.map((h) => ({
			source: h.source,
			name: SOURCE_NAMES[h.source] ?? h.source,
			at: h.lastOk,
		})),
		gaps: gaps.map((g) => {
			const [kindLabel, button] = GAP_KIND[g.kind] ?? [g.kind, 'Fill in'];
			const fix = isManualKind(g.kind)
				? `/admin/data/${g.game}/${g.kind}${g.entityId ? `?id=${encodeURIComponent(g.entityId)}` : '?new=1'}&gap=${encodeURIComponent(g.reason)}`
				: g.kind === 'sources'
					? '/settings'
					: null;
			return {
				key: g.key,
				game: g.game.toUpperCase(),
				reason: g.reason,
				kindLabel,
				button,
				fix,
				detectedAt: g.detectedAt,
			};
		}),
		resolved: resolved.map((g) => ({ key: g.key, reason: g.reason, at: g.resolvedAt })),
		edits: edits.map((e) => ({ ...e.a, user: e.user ?? 'Worker' })),
		channels: {
			discord: Boolean(channels.discordWebhook || process.env.DISCORD_WEBHOOK_URL),
			adminDiscord: Boolean(channels.adminDiscordWebhook),
			email: Boolean(channels.email || process.env.ALERT_EMAIL_TO),
		},
	};
};

export const actions: Actions = {
	/** "Retry now": runs the job that feeds a failing source. */
	retry: async ({ request, locals }) => {
		requireAdmin(locals.user);
		const job = String((await request.formData()).get('job'));
		if (!Object.values(SOURCE_JOB).includes(job)) return { ok: false };
		await runJob(job, true);
		return { ok: true };
	},

	/**
	 * Imports a pasted synergy section for one agent: only which agents are named, and in which group, is
	 * kept; each pair becomes a proposed rule (stronger for earlier groups) to approve in Team Builder.
	 */
	synergy: async ({ request, locals }) => {
		requireAdmin(locals.user);
		const f = await request.formData();
		const agent = String(f.get('agent') ?? '');
		const text = String(f.get('text') ?? '').slice(0, 50_000);
		const db = getDb();
		const known = db
			.select({ id: t.characters.id, name: t.characters.name })
			.from(t.characters)
			.where(eq(t.characters.game, 'zzz'))
			.all()
			.filter((c) => /^\d+$/.test(c.id));
		const subject = known.find((c) => c.id === agent);
		if (!subject || !text.trim())
			return { synergy: { error: 'Pick the agent and paste their synergy list.' } };
		const parsed = parseSynergyList(text, agent, known);
		if (!parsed.groups.length)
			return { synergy: { error: 'No known agents found in that text.', unknown: parsed.unknown } };
		// Where it came from: the links' site, else the optional source page, else just "pasted".
		const raw = String(f.get('url') ?? '').trim();
		const url = URL.canParse(raw) && /^https?:/.test(raw) ? raw : '';
		const source = (parsed.hosts[0] ?? (url ? new URL(url).host : 'pasted')).replace(/^www\./, '');
		const result = proposeSynergies(db, 'zzz', agent, parsed, { name: source, ...(url ? { url } : {}) });
		audit(locals.user, 'rules.import', 'zzz', 'rules', agent, null, { count: result.proposed, source });
		const name = (id: string) => known.find((c) => c.id === id)?.name ?? id;
		return {
			synergy: {
				...result,
				agent: subject.name,
				groups: parsed.groups.map((g) => g.ids.map(name)),
				unknown: parsed.unknown,
			},
		};
	},
};
