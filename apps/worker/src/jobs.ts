// The worker's jobs: name, cadence (cron in local TZ) and what each runs. Later phases add rows here
// (Phase 4: notes, roster, endgame, checkin; Phase 7: digest; Phase 9: rules).
import type { GameAdapter, RecordKind } from '@gp/core';
import type { Db } from '@gp/db';
import { ADAPTERS } from './adapters';
import { backupDb, pruneSnapshots } from './maintenance';
import { type SourceRun, syncGame } from './sync';
import { runTimers } from './timers';

export interface Job {
	name: string;
	/** Cron expression; undefined for jobs only triggered by events or the run API (ocr). */
	cron?: string;
	/** What the job did, for the log line and the health endpoint. */
	run(db: Db): Promise<unknown>;
}

/** Runs some sources of every game with an adapter and summarises the result. */
async function syncAll(db: Db, sources: string[], only?: RecordKind[]) {
	const runs: SourceRun[] = [];
	for (const adapter of Object.values(ADAPTERS) as GameAdapter[])
		runs.push(...(await syncGame(db, adapter, { sources, ...(only ? { only } : {}) })));
	const failed = runs.filter((r) => !r.ok);
	if (failed.length) throw new Error(failed.map((r) => `${r.kind}/${r.source}: ${r.error}`).join('; '));
	return {
		runs: runs.length,
		changed: runs.reduce((n, r) => n + r.changed, 0),
		events: runs.reduce((n, r) => n + r.events, 0),
	};
}

export const jobs: Job[] = [
	// HoYoLAB notices → versions, banners, announcements, events.
	{ name: 'news', cron: '*/15 * * * *', run: (db) => syncAll(db, ['hoyolab-news']) },
	// Code lists → code.new (auto-redeem in Phase 4, alerts in Phase 7).
	{ name: 'codes', cron: '5 * * * *', run: (db) => syncAll(db, ['hoyo-codes', 'ennead']) },
	// Community tiers, team usage and the event schedule.
	{
		name: 'meta',
		cron: '20 */6 * * *',
		run: (db) => syncAll(db, ['zzz-build'], ['tiers', 'usage', 'events']),
	},
	// Static game data: agents, W-Engines (Enka + wiki), then builds and materials.
	{
		name: 'static',
		cron: '0 4 * * *',
		run: async (db) => ({
			data: await syncAll(db, ['enka-store', 'hoyowiki'], ['characters', 'weapons']),
			builds: await syncAll(db, ['zzz-build'], ['builds']),
		}),
	},
	// The wiki catalog (discs, Bangboo, materials, enemies) changes only with a version.
	{ name: 'catalog', cron: '45 4 * * 1', run: (db) => syncAll(db, ['hoyowiki'], ['catalog']) },
	// banner.live / banner.ending / event.ending as time passes.
	{ name: 'timers', cron: '* * * * *', run: async (db) => ({ fired: runTimers(db) }) },
	// Reward-box OCR; the event loop triggers it after news finds new events.
	{ name: 'ocr', run: (db) => syncAll(db, ['ocr']) },
	{ name: 'backup', cron: '0 3 * * *', run: async (db) => ({ file: backupDb(db) }) },
	{ name: 'prune', cron: '0 5 * * 1', run: async (db) => ({ removed: pruneSnapshots(db) }) },
];
