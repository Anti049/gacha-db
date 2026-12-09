// The worker's jobs: name, cadence (cron in local TZ) and what each runs. Later phases add rows here
// (Phase 4: notes, roster, endgame, checkin; Phase 7: digest; Phase 9: rules).
import type { GameAdapter, RecordKind } from '@gp/core';
import type { Db } from '@gp/db';
import { ADAPTERS } from '@gp/server';
import { checkinJob, endgameJob, hoyolabAccounts, mimoJob, notesJob, redeemJob, rosterJob } from './accounts';
import { digestJob } from './alerts/digest';
import { publishStates } from './alerts/mqtt';
import { calendarSources } from './calendar';
import { refreshAll } from './engine-refresh';
import { backupDb, pruneSnapshots } from './maintenance';
import { fillMaterials } from './materials';
import { runSource, type SourceRun, syncGame } from './sync';
import { runTimers } from './timers';

export interface Job {
	name: string;
	/** Cron expression; undefined for jobs only triggered by events or the run API (ocr). */
	cron?: string;
	/** IANA zone for the cron; defaults to TZ. Check-in uses the game server's zone. */
	timezone?: string;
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

/**
 * The game server's zone as an IANA name. POSIX "Etc/GMT" zones have the sign flipped: UTC−5 is Etc/GMT+5.
 * America is UTC−5 (the default), Europe UTC+1, Asia and TW/HK/MO UTC+8; GP_SERVER_UTC_OFFSET picks one.
 */
export function serverZone(offset = Number(process.env.GP_SERVER_UTC_OFFSET ?? -5)) {
	return offset === 0 ? 'Etc/UTC' : `Etc/GMT${offset < 0 ? '+' : '-'}${Math.abs(offset)}`;
}

export const jobs: Job[] = [
	// HoYoLAB notices → versions, banners, announcements, events; then the in-game calendar when an account is signed in.
	{
		name: 'news',
		cron: '*/15 * * * *',
		run: async (db) => {
			const news = await syncAll(db, ['hoyolab-news']);
			if (!hoyolabAccounts(db, 'zzz').length || !ADAPTERS.zzz) return { news };
			const cal = calendarSources(db);
			const runs = [
				await runSource(db, ADAPTERS.zzz, 'banners', cal.banners),
				await runSource(db, ADAPTERS.zzz, 'events', cal.events),
			];
			return {
				news,
				calendar: runs.map((r) => ({ kind: r.kind, ok: r.ok, changed: r.changed, error: r.error })),
			};
		},
	},
	// Code lists → code.new, then redeem new codes on every signed-in account.
	{
		name: 'codes',
		cron: '5 * * * *',
		run: async (db) => ({ sync: await syncAll(db, ['hoyo-codes', 'ennead']), redeem: await redeemJob(db) }),
	},
	// Account data through the sidecar (Phase 4).
	{ name: 'notes', cron: '*/30 * * * *', run: notesJob },
	{ name: 'roster', cron: '10 */6 * * *', run: rosterJob },
	{ name: 'endgame', cron: '30 */6 * * *', run: endgameJob },
	// Mimo once a day, for profiles that turned it on in Settings.
	{ name: 'mimo', cron: '20 1 * * *', run: mimoJob },
	// Daily check-in just after the server's daily reset: 00:07 server time (GP_CHECKIN_CRON overrides),
	// jittered 0–10 minutes so the request never lands at the same second every day.
	{
		name: 'checkin',
		cron: process.env.GP_CHECKIN_CRON ?? '7 0 * * *',
		timezone: serverZone(),
		run: async (db) => {
			await Bun.sleep(Math.floor(Math.random() * 10 * 60_000));
			return checkinJob(db);
		},
	},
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
	// Then the farming planner's material table is refreshed from it.
	{
		name: 'catalog',
		cron: '45 4 * * 1',
		run: async (db) => ({ sync: await syncAll(db, ['hoyowiki'], ['catalog']), materials: fillMaterials(db) }),
	},
	// banner.soon / banner.live / banner.ending / event.ending / source.down as time passes.
	{ name: 'timers', cron: '* * * * *', run: async (db) => ({ fired: runTimers(db) }) },
	// Weekly digest email (Phase 7.7), Sunday evening.
	{ name: 'digest', cron: '0 18 * * 0', run: digestJob },
	// Home Assistant sensor states every 5 minutes (no-op without MQTT_URL).
	{ name: 'mqtt', cron: '*/5 * * * *', run: async (db) => publishStates(db) },
	// Reward-box OCR; the event loop triggers it after news finds new events.
	{ name: 'ocr', run: (db) => syncAll(db, ['ocr']) },
	// Engine results for every profile. The event loop triggers it when inputs change; hourly keeps plans
	// current as time passes (income arriving, banners closing).
	{ name: 'engine', cron: '0 * * * *', run: async (db) => refreshAll(db) },
	{ name: 'backup', cron: '0 3 * * *', run: async (db) => ({ file: backupDb(db) }) },
	{ name: 'prune', cron: '0 5 * * 1', run: async (db) => ({ removed: pruneSnapshots(db) }) },
];
