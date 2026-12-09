// Time-based events the sync cannot see: a banner going live, a banner or event entering its last 48 hours.
// Runs every minute; each event is emitted once per banner/event (checked against domain_events).
import { type Db, t } from '@gp/db';
import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { emit } from './store';

/** "Ending soon" means less than this before the end. */
export const ENDING_WINDOW_MS = 48 * 3600_000;

/** True when an event of this type was already emitted for this subject id. */
function alreadyEmitted(db: Db, type: string, id: string) {
	return !!db
		.select({ id: t.domainEvents.id })
		.from(t.domainEvents)
		.where(and(eq(t.domainEvents.type, type), sql`json_extract(${t.domainEvents.payload}, '$.id') = ${id}`))
		.get();
}

/** "Starts soon" means less than this before the start. */
export const SOON_WINDOW_MS = 72 * 3600_000;
/** A source degraded for this long emits source.down. */
export const DOWN_AFTER_MS = 24 * 3600_000;

export function runTimers(db: Db, now = new Date()): string[] {
	const fired: string[] = [];
	const iso = now.toISOString();
	const soon = new Date(now.getTime() + ENDING_WINDOW_MS).toISOString();
	const once = (type: string, payload: { id: string } & Record<string, unknown>) => {
		if (alreadyEmitted(db, type, payload.id)) return;
		emit(db, type, payload);
		fired.push(`${type} ${payload.id}`);
	};
	for (const b of db
		.select()
		.from(t.banners)
		.where(and(lte(t.banners.startAt, iso), gt(t.banners.endAt, iso)))
		.all())
		once('banner.live', {
			game: b.game,
			id: b.id,
			channelName: b.channelName,
			featuredIds: b.featuredIds,
			endAt: b.endAt,
		});
	for (const b of db
		.select()
		.from(t.banners)
		.where(and(gt(t.banners.endAt, iso), lte(t.banners.endAt, soon)))
		.all())
		once('banner.ending', {
			game: b.game,
			id: b.id,
			channelName: b.channelName,
			featuredIds: b.featuredIds,
			endAt: b.endAt,
		});
	for (const e of db
		.select()
		.from(t.events)
		.where(and(gt(t.events.endAt, iso), lte(t.events.endAt, soon)))
		.all())
		once('event.ending', { game: e.game, id: e.id, name: e.name, endAt: e.endAt });
	// Three days before a banner starts (Phase 7).
	const startSoon = new Date(now.getTime() + SOON_WINDOW_MS).toISOString();
	for (const b of db
		.select()
		.from(t.banners)
		.where(and(gt(t.banners.startAt, iso), lte(t.banners.startAt, startSoon)))
		.all())
		once('banner.soon', {
			game: b.game,
			id: b.id,
			channelName: b.channelName,
			featuredIds: b.featuredIds,
			startAt: b.startAt,
			endAt: b.endAt,
		});
	// A source failing for 24 h, once per outage: the id includes when it last worked (Phase 7).
	const downBefore = new Date(now.getTime() - DOWN_AFTER_MS).toISOString();
	for (const s of db.select().from(t.sourceHealth).where(eq(t.sourceHealth.status, 'degraded')).all())
		if ((s.lastOk ?? '') < downBefore && (s.lastErrorAt ?? '') >= downBefore)
			once('source.down', {
				id: `${s.source}:${s.lastOk ?? 'never'}`,
				source: s.source,
				since: s.lastOk,
				error: s.lastError,
			});

	// Battery full (from the 30-minute notes sync), at most once per account per day.
	for (const row of db
		.select({ s: t.accountState, a: t.accounts })
		.from(t.accountState)
		.innerJoin(t.accounts, eq(t.accounts.id, t.accountState.accountId))
		.where(eq(t.accountState.kind, 'notes'))
		.all()) {
		const b = (row.s.data as { battery?: { current: number; max: number } } | null)?.battery;
		if (b && b.max > 0 && b.current >= b.max)
			once('battery.full', {
				id: `${row.a.id}:${iso.slice(0, 10)}`,
				profileId: row.a.profileId,
				game: row.a.game,
				current: b.current,
				max: b.max,
			});
	}

	// Shiyu Defense or Deadly Assault not cleared with under a day left in the cycle, once per cycle.
	const dayLeft = new Date(now.getTime() + 24 * 3600_000).toISOString();
	for (const r of db
		.select({ r: t.endgameRuns, a: t.accounts })
		.from(t.endgameRuns)
		.innerJoin(t.accounts, eq(t.accounts.id, t.endgameRuns.accountId))
		.where(and(gt(t.endgameRuns.endAt, iso), lte(t.endgameRuns.endAt, dayLeft)))
		.all()) {
		const sum = r.r.summary as { cleared?: boolean; hasData?: boolean };
		const cleared = r.r.mode === 'shiyu' ? sum.cleared === true : sum.hasData === true;
		if (!cleared)
			once('endgame.uncleared', {
				id: `${r.a.id}:${r.r.mode}:${r.r.cycleId}`,
				profileId: r.a.profileId,
				mode: r.r.mode,
				endAt: r.r.endAt,
			});
	}
	return fired;
}
