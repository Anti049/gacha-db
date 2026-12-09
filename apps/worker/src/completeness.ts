// Phase 9D jobs: the generic HoYoWiki menus (systems, NPCs and lore), the endgame cycle archive and the
// HoYoLAB income ledger. Each is safe to re-run: rows are upserted by their natural keys.
import {
	categoryMembers,
	ENTRY_MENUS,
	type EntryMenu,
	fetchWikiEntries,
	norm,
	pagesWikitext,
	parseAchievement,
	type WikiEntryRecord,
	type WikiItem,
} from '@gp/adapter-zzz';
import { type Db, t } from '@gp/db';
import { call } from '@gp/sidecar';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { forEachAccount } from './accounts';

const GAME = 'zzz';
const DAY = 86_400_000;
const now = () => new Date().toISOString();

// ── Wiki entries ──

export interface EntryDeps {
	fetch: (
		menus: readonly EntryMenu[],
		skip: (menuId: number, item: WikiItem) => boolean,
	) => Promise<WikiEntryRecord[]>;
}
const liveEntries: EntryDeps = { fetch: fetchWikiEntries };

/**
 * wiki-entries (weekly): every entry of the generic HoYoWiki menus. The list API gives no change date, so
 * entries read in the last six days are skipped; a weekly run therefore reads each entry once.
 */
export async function wikiEntriesJob(db: Db, deps: EntryDeps = liveEntries) {
	if (process.env.GP_HOYOWIKI === 'off') return { skipped: 'GP_HOYOWIKI=off' };
	const fresh = new Set(
		db
			.select({ id: t.wikiEntries.entryId, at: t.wikiEntries.updatedAt })
			.from(t.wikiEntries)
			.where(eq(t.wikiEntries.game, GAME))
			.all()
			.filter((r) => Date.now() - Date.parse(r.at) < 6 * DAY)
			.map((r) => r.id),
	);
	const records = await deps.fetch(ENTRY_MENUS, (_m, it) => fresh.has(it.entry_page_id));
	const menu = new Map<number, EntryMenu>(ENTRY_MENUS.map((m) => [m.id, m]));
	for (const r of records) {
		const m = menu.get(r.menuId);
		if (!m) continue;
		const row = {
			game: GAME,
			entryId: r.entryId,
			menuId: r.menuId,
			kind: m.label,
			grp: m.group,
			name: r.name,
			iconUrl: r.iconUrl,
			imageUrl: r.imageUrl,
			fields: r.fields,
			sections: r.sections,
			provenance: {
				source: 'hoyowiki',
				fetchedAt: now(),
				confidence: 'official' as const,
				url: `https://wiki.hoyolab.com/pc/zzz/entry/${r.entryId}`,
			},
			updatedAt: now(),
		};
		db.insert(t.wikiEntries)
			.values(row)
			.onConflictDoUpdate({ target: [t.wikiEntries.game, t.wikiEntries.entryId], set: row })
			.run();
	}
	return { entries: records.length, skipped: fresh.size };
}

// ── Endgame cycles ──

type Mode = 'shiyu' | 'deadly-assault';
/** Cycle lengths for estimates when no account has synced the official dates (from the wiki's activity pages). */
export const PERIOD_DAYS: Record<Mode, number> = { shiyu: 14, 'deadly-assault': 14 };
type Stage = (typeof t.endgameCycles.$inferSelect)['stages'][number];
type Enemy = Stage['enemies'][number];

/** Attribute names from HoYoLAB detail (enums like "ELEMENT_TYPE_FIRE" or numbers) as the wiki spells them. */
const ELEMENTS: Record<string, string> = {
	'200': 'Physical',
	'201': 'Fire',
	'202': 'Ice',
	'203': 'Electric',
	'205': 'Ether',
	'208': 'Wind',
	physical: 'Physical',
	fire: 'Fire',
	ice: 'Ice',
	elec: 'Electric',
	electric: 'Electric',
	ether: 'Ether',
	wind: 'Wind',
};
const element = (x: unknown) => {
	const k = String(x ?? '')
		.toLowerCase()
		.replace(/^element_type_|^damage_type_/, '');
	return ELEMENTS[k] ?? null;
};

/**
 * Best effort over HoYoLAB's raw detail (its shape changes between versions): every object under a key that
 * mentions enemies or monsters and has a name becomes an enemy, with any weakness fields it carries. Each
 * node-like object that holds enemies becomes one group, in order, so groups line up with the stages.
 */
export function detailEnemies(detail: unknown): Enemy[][] {
	const groups: Enemy[][] = [];
	const walk = (v: unknown) => {
		if (Array.isArray(v)) {
			for (const x of v) walk(x);
			return;
		}
		if (!v || typeof v !== 'object') return;
		const o = v as Record<string, unknown>;
		let found: Enemy[] = [];
		for (const [k, x] of Object.entries(o)) {
			if (!/enem|monster/i.test(k) || !Array.isArray(x)) continue;
			found = found.concat(
				(x as Record<string, unknown>[])
					.filter((e) => e && typeof e.name === 'string')
					.map((e) => {
						const weak = [e.weakness, e.weak_element_type, e.weak_elements].flat().map(element);
						const resist = [e.resistance, e.resist_element_type, e.resist_elements].flat().map(element);
						return {
							name: String(e.name),
							id: null,
							weakness: weak.filter((w): w is string => !!w),
							resistance: resist.filter((w): w is string => !!w),
						};
					}),
			);
		}
		if (found.length) groups.push(found);
		for (const [k, x] of Object.entries(o)) if (!/enem|monster/i.test(k)) walk(x);
	};
	walk(detail);
	return groups;
}

/** Buff text from the raw detail: any {title|name, text|desc} under a key that mentions buffs. */
export function detailBuff(detail: unknown): string | null {
	const out: string[] = [];
	const walk = (v: unknown) => {
		if (Array.isArray(v)) return v.forEach(walk);
		if (!v || typeof v !== 'object') return;
		for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
			if (/buff/i.test(k) && Array.isArray(x))
				for (const b of x as Record<string, unknown>[]) {
					const title = b?.title ?? b?.name;
					const text = b?.text ?? b?.desc;
					if (typeof title === 'string' && !out.includes(title))
						out.push(typeof text === 'string' && text ? `${title}: ${text.replace(/<[^>]+>/g, '')}` : title);
				}
			else walk(x);
		}
	};
	walk(detail);
	return out.length ? out.join('\n') : null;
}

/**
 * cycles (after each meta run and each endgame run): keeps one row per Shiyu Defense and Deadly Assault cycle.
 * Dates come from any account's synced results (official) or, failing that, from the previous cycle plus the
 * usual length (estimate). Stages and the most used teams come from zzz-build's usage while the cycle runs;
 * enemy weaknesses from HoYoLAB's detail or the wiki's enemy catalog. Older cycles keep their last snapshot.
 */
export function cyclesJob(db: Db, at = new Date()) {
	const nowIso = at.toISOString();
	const enemies = db
		.select({ id: t.catalog.id, name: t.catalog.name, data: t.catalog.data })
		.from(t.catalog)
		.where(and(eq(t.catalog.game, GAME), eq(t.catalog.kind, 'enemy')))
		.all();
	/** A boss name ("Kusarikku") → the wiki enemy whose name contains it (shortest such name wins). */
	const catalogEnemy = (name: string): Enemy => {
		const n = norm(name);
		const hit = enemies
			.filter((e) => norm(e.name).includes(n) || n.includes(norm(e.name)))
			.sort((a, b) => a.name.length - b.name.length)[0];
		const d = (hit?.data ?? {}) as { weakness?: string[]; resistance?: string[] };
		return { name, id: hit?.id ?? null, weakness: d.weakness ?? [], resistance: d.resistance ?? [] };
	};
	const usage = db
		.select()
		.from(t.teamUsage)
		.where(eq(t.teamUsage.game, GAME))
		.orderBy(desc(t.teamUsage.asOf))
		.all();
	const asOf = usage[0]?.asOf ?? null;
	const out: Record<string, string> = {};
	for (const mode of ['shiyu', 'deadly-assault'] as Mode[]) {
		const runs = db
			.select()
			.from(t.endgameRuns)
			.where(and(eq(t.endgameRuns.game, GAME), eq(t.endgameRuns.mode, mode)))
			.orderBy(desc(t.endgameRuns.startAt))
			.all()
			.filter((r) => r.startAt);
		// Every cycle an account reported (current and previous) is official history: store it if missing.
		for (const r of runs) {
			const exists = db
				.select({ id: t.endgameCycles.cycleId })
				.from(t.endgameCycles)
				.where(
					and(
						eq(t.endgameCycles.game, GAME),
						eq(t.endgameCycles.mode, mode),
						eq(t.endgameCycles.cycleId, r.cycleId),
					),
				)
				.get();
			if (exists) continue;
			// Estimated rows that overlap the official dates were guesses at this same cycle: drop them.
			const offStart = Date.parse(r.startAt ?? nowIso);
			const offEnd = r.endAt ? Date.parse(r.endAt) : offStart + PERIOD_DAYS[mode] * DAY;
			for (const e of db
				.select()
				.from(t.endgameCycles)
				.where(
					and(
						eq(t.endgameCycles.game, GAME),
						eq(t.endgameCycles.mode, mode),
						eq(t.endgameCycles.datesFrom, 'estimate'),
					),
				)
				.all()) {
				const eStart = Date.parse(e.startAt);
				const eEnd = e.endAt ? Date.parse(e.endAt) : eStart + PERIOD_DAYS[mode] * DAY;
				if (eStart < offEnd && eEnd > offStart)
					db.delete(t.endgameCycles)
						.where(
							and(
								eq(t.endgameCycles.game, GAME),
								eq(t.endgameCycles.mode, mode),
								eq(t.endgameCycles.cycleId, e.cycleId),
							),
						)
						.run();
			}
			const groups = detailEnemies(r.detail);
			db.insert(t.endgameCycles)
				.values({
					game: GAME,
					mode,
					cycleId: r.cycleId,
					startAt: r.startAt ?? nowIso,
					endAt: r.endAt,
					datesFrom: 'official',
					buff: detailBuff(r.detail),
					stages: groups.map((g, i) => ({ stage: `Node ${i + 1}`, enemies: g })),
					topTeams: [],
					usageAsOf: null,
					closedAt: r.endAt && r.endAt <= nowIso ? r.endAt : null,
					updatedAt: nowIso,
				})
				.run();
		}
		// The current cycle: the official one that has not ended, else continue the last known one by estimate.
		const cycles = () =>
			db
				.select()
				.from(t.endgameCycles)
				.where(and(eq(t.endgameCycles.game, GAME), eq(t.endgameCycles.mode, mode)))
				.orderBy(desc(t.endgameCycles.startAt))
				.all();
		let current = cycles().find((c) => c.startAt <= nowIso && (!c.endAt || c.endAt > nowIso));
		if (!current) {
			const last = cycles()[0];
			// With no history, the latest usage stats were taken during the running cycle: start it there.
			const statsDate = asOf && at.getTime() - Date.parse(asOf) < PERIOD_DAYS[mode] * DAY ? asOf : null;
			let start = last?.endAt ?? statsDate ?? nowIso.slice(0, 10);
			// Skip whole periods if the app was off for a while, so the estimate lands on today.
			while (Date.parse(start) + PERIOD_DAYS[mode] * DAY <= at.getTime())
				start = new Date(Date.parse(start) + PERIOD_DAYS[mode] * DAY).toISOString();
			const row = {
				game: GAME,
				mode,
				cycleId: `est-${start.slice(0, 10)}`,
				startAt: start,
				endAt: last?.endAt ? new Date(Date.parse(start) + PERIOD_DAYS[mode] * DAY).toISOString() : null,
				datesFrom: 'estimate',
				buff: null,
				stages: [],
				topTeams: [],
				usageAsOf: null,
				closedAt: null,
				updatedAt: nowIso,
			};
			db.insert(t.endgameCycles).values(row).onConflictDoNothing().run();
			current = cycles().find((c) => c.cycleId === row.cycleId);
		}
		if (!current) continue;
		// Close every other open cycle of this mode.
		for (const c of cycles())
			if (c.cycleId !== current.cycleId && !c.closedAt)
				db.update(t.endgameCycles)
					.set({ closedAt: c.endAt && c.endAt < nowIso ? c.endAt : nowIso })
					.where(
						and(
							eq(t.endgameCycles.game, GAME),
							eq(t.endgameCycles.mode, mode),
							eq(t.endgameCycles.cycleId, c.cycleId),
							isNull(t.endgameCycles.closedAt),
						),
					)
					.run();
		// Usage stats belong to the cycle they were taken in: usually the current one, but a first sync can find
		// stats from just before today's cycle began, which then fill the previous cycle (if it has none yet).
		const rows = usage.filter((u) => u.mode === mode && u.asOf === asOf);
		const owner =
			asOf && rows.length
				? cycles().find((c) => c.startAt.slice(0, 10) <= asOf && (!c.endAt || c.endAt.slice(0, 10) > asOf))
				: undefined;
		if (asOf && owner && (owner.cycleId === current.cycleId || !owner.topTeams.length)) {
			const names = [...new Set(rows.map((u) => u.stage))].sort();
			const detailGroups = owner.stages.filter((s) => s.stage.startsWith('Node ')).map((s) => s.enemies);
			const stages: Stage[] = names.map((stage, i) => ({
				stage,
				// Deadly Assault stages are bosses: look them up in the wiki. Shiyu takes HoYoLAB's groups by order.
				enemies: mode === 'deadly-assault' ? [catalogEnemy(stage)] : (detailGroups[i] ?? []),
			}));
			const seen = new Set<string>();
			const topTeams = [...rows]
				.sort((a, b) => b.appearance - a.appearance)
				.filter((u) => {
					const k = u.members.join('+');
					return !seen.has(k) && !!seen.add(k);
				})
				.slice(0, 5)
				.map((u) => ({ members: u.members, appearance: u.appearance, stage: u.stage }));
			db.update(t.endgameCycles)
				.set({ stages, topTeams, usageAsOf: asOf, updatedAt: nowIso })
				.where(
					and(
						eq(t.endgameCycles.game, GAME),
						eq(t.endgameCycles.mode, mode),
						eq(t.endgameCycles.cycleId, owner.cycleId),
					),
				)
				.run();
		}
		out[mode] = current.cycleId;
	}
	return Promise.resolve({ current: out });
}

// ── Income ledger ──

type Diary = {
	month: string;
	polychromeBySource: { source: string; amount: number }[];
	totals: { type: string; amount: number }[];
	monthOptions: string[];
};
const ym = (m: string) => `${m.slice(0, 4)}-${m.slice(4, 6)}`;

/**
 * ledger (daily): HoYoLAB's income ledger for every month it still keeps. Past months are read once; the
 * current month is refreshed each run. Polychromes come split by source; tapes are summed from the detail list.
 */
export function ledgerJob(db: Db) {
	return forEachAccount(db, GAME, async (a, cookies) => {
		const base = { cookies, uid: a.uid ? Number(a.uid) : null };
		const first = await call<Diary>('/zzz/diary', base);
		const stored = new Set(
			db
				.select({ m: t.ledger.month })
				.from(t.ledger)
				.where(eq(t.ledger.accountId, a.id))
				.all()
				.map((r) => r.m),
		);
		let n = 0;
		for (const month of first.monthOptions.length ? first.monthOptions : [first.month]) {
			const isCurrent = month === first.monthOptions[0] || month === first.month;
			if (!isCurrent && stored.has(ym(month))) continue;
			const d = month === first.month ? first : await call<Diary>('/zzz/diary', { ...base, month });
			const sources = Object.fromEntries(d.polychromeBySource.map((p) => [p.source, p.amount]));
			const total =
				d.totals.find((x) => x.type === 'PolychromesData')?.amount ??
				Object.values(sources).reduce((s, v) => s + v, 0);
			save(db, a.id, ym(month), 'polychrome', total, sources);
			const tapes = await call<{ total: number; bySource: Record<string, number> }>('/zzz/diary-detail', {
				...base,
				month,
				type: 'MatserTapeData',
			});
			save(db, a.id, ym(month), 'tapes', tapes.total, tapes.bySource);
			n++;
		}
		return { months: n };
	});
}

function save(
	db: Db,
	accountId: number,
	month: string,
	currency: string,
	total: number,
	sources: Record<string, number>,
) {
	const row = { accountId, game: GAME, month, currency, total, sources, fetchedAt: now() };
	db.insert(t.ledger)
		.values(row)
		.onConflictDoUpdate({ target: [t.ledger.accountId, t.ledger.month, t.ledger.currency], set: row })
		.run();
}

// ── Achievements (optional) ──

export interface AchievementDeps {
	members: (category: string) => Promise<string[]>;
	pages: (titles: string[]) => Promise<{ title: string; text: string }[]>;
}
const liveAchievements: AchievementDeps = { members: categoryMembers, pages: pagesWikitext };

/**
 * achievements (weekly): the wiki's achievement list, read only while at least one profile has the feature
 * turned on in Settings, because ticking them off is manual data. About twenty batched wiki calls.
 */
export async function achievementsJob(db: Db, deps: AchievementDeps = liveAchievements) {
	if (process.env.GP_WIKI === 'off') return { skipped: 'GP_WIKI=off' };
	const on = db
		.select({ s: t.profiles.settings })
		.from(t.profiles)
		.all()
		.some((p) => (p.s as { achievements?: boolean }).achievements === true);
	if (!on) return { skipped: 'no profile has achievements turned on' };
	const titles = (await deps.members('Achievements')).filter((x) => !x.startsWith('Category:'));
	let n = 0;
	for (let i = 0; i < titles.length; i += 50)
		for (const p of await deps.pages(titles.slice(i, i + 50))) {
			const a = parseAchievement(p.title, p.text);
			if (!a) continue;
			const row = {
				game: GAME,
				id: a.id,
				category: a.category,
				name: a.name,
				grp: a.group,
				description: a.description,
				rank: a.rank,
				provenance: { source: 'fandom', fetchedAt: now(), confidence: 'community' as const, url: a.url },
			};
			db.insert(t.achievements)
				.values(row)
				.onConflictDoUpdate({ target: [t.achievements.game, t.achievements.id], set: row })
				.run();
			n++;
		}
	return { achievements: n };
}
