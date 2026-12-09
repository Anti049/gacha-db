// The worker's jobs: name, cadence (cron in local TZ) and what each runs. Later phases add rows here
// (Phase 4: notes, roster, endgame, checkin; Phase 7: digest; Phase 9: rules).
import type { GameAdapter, RecordKind } from '@gp/core';
import type { Db } from '@gp/db';
import { ADAPTERS } from '@gp/server';
import { checkinJob, endgameJob, hoyolabAccounts, mimoJob, notesJob, redeemJob, rosterJob } from './accounts';
import { patchJob, rulesJob } from './ai';
import { digestJob } from './alerts/digest';
import { publishStates } from './alerts/mqtt';
import { calendarSources } from './calendar';
import { achievementsJob, cyclesJob, ledgerJob, wikiEntriesJob } from './completeness';
import { inventoryJob, pollJob, targetsJob } from './dailies';
import { refreshAll } from './engine-refresh';
import { gapsJob } from './gaps';
import { KINDS } from './kinds';
import { articlesJob, guidesAiJob, reviewsJob, searchJob, videosJob, wikiJob } from './knowledge';
import { backupDb, pruneSnapshots } from './maintenance';
import { releaseFields } from './manual';
import { fillMaterials } from './materials';
import { runSource, type SourceRun, syncGame } from './sync';
import { runTimers } from './timers';

export interface Job {
	name: string;
	/** Cron expression; undefined for jobs only triggered by events or the run API (ocr). */
	cron?: string;
	/** IANA zone for the cron; defaults to TZ. Check-in uses the game server's zone. */
	timezone?: string;
	/** What the job did, for the log line and the health endpoint. `params` come from the run API's query. */
	run(db: Db, params?: Record<string, string>): Promise<unknown>;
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

/** Runs the merge for one kind with only the manual sources (and whatever they change). */
/**
 * Re-merges one kind after an admin edit. When an override was cleared (`release` = entity id, `fields` =
 * comma list), those fields lose their manual owner first and the kind's real sources run again, so the
 * synced values come back; otherwise only the manual sources run (fast, no network).
 */
async function mergeManual(db: Db, params: Record<string, string> = {}) {
	const game = params.game ?? 'zzz';
	const kind = (params.kind ?? 'characters') as RecordKind;
	const adapter = ADAPTERS[game];
	if (!adapter) throw new Error(`No adapter for ${game}`);
	if (!(kind in KINDS)) throw new Error(`Unknown kind ${kind}`);
	const fields = (params.fields ?? '').split(',').filter(Boolean);
	if (params.release && fields.length) releaseFields(db, game, kind, params.release, fields);
	// An empty sources list keeps the real sources out; the manual ones always ride along.
	const resync = Boolean(params.release);
	return (
		await syncGame(db, adapter, { only: [kind], ...(resync ? {} : { sources: [] }), icons: false })
	).map((r) => ({ source: r.source, changed: r.changed, events: r.events }));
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
	// Your results, then the cycle archive (official dates arrive with them).
	{
		name: 'endgame',
		cron: '30 */6 * * *',
		run: async (db) => ({ runs: await endgameJob(db), cycles: await cyclesJob(db) }),
	},
	// HoYoLAB's income ledger (Phase 9D.4): past months once, the current month daily.
	{ name: 'ledger', cron: '50 2 * * *', run: ledgerJob },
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
		// The endgame cycle archive takes the fresh usage stats right after (Phase 9D.2).
		run: async (db) => ({
			sync: await syncAll(db, ['zzz-build'], ['tiers', 'usage', 'events']),
			cycles: await cyclesJob(db),
		}),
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
	// The other HoYoWiki menus (gameplay systems, NPCs, districts, factions, encyclopedia), weekly (Phase 9D.1).
	{ name: 'wiki-entries', cron: '15 5 * * 2', run: async (db) => wikiEntriesJob(db) },
	// The achievement checklist, only while a profile has it turned on (Phase 9D.4, optional).
	{ name: 'achievements', cron: '35 5 * * 2', run: async (db) => achievementsJob(db) },
	// banner.soon / banner.live / banner.ending / event.ending / source.down as time passes.
	{ name: 'timers', cron: '* * * * *', run: async (db) => ({ fired: runTimers(db) }) },
	// Data gaps for the admin inbox and alerts (Phase 8.10).
	{ name: 'gaps', cron: '40 * * * *', run: async (db) => gapsJob(db) },
	// Re-merge one kind after an admin saves a manual entry (run API with ?game=&kind=; Phase 8.8).
	{ name: 'merge-manual', run: async (db, params) => mergeManual(db, params) },
	// AI rule proposals from kits (Phase 9.3): after kit events, and daily to work through a backlog.
	// Nothing happens while AI is off. ?ids=1191,1301 limits it; ?force=1 re-reads unchanged kits.
	{ name: 'rules', cron: '20 5 * * *', run: async (db, params) => rulesJob(db, params) },
	// Patch impact per profile (Phase 9.7): after version.update, or on demand with ?version=3.4.
	{ name: 'patch', run: async (db, params) => patchJob(db, params) },
	// Knowledge hub (Phase 9C): the wiki daily (revision ids first, so only changed pages are fetched;
	// ?only=agents,story,… narrows it), zzz-build articles every 2 hours, videos daily (YouTube Data API),
	// review links weekly, AI guide drafts daily and on new kits, and the search index after each of them.
	{
		name: 'wiki',
		cron: '15 5 * * *',
		run: async (db, params) => ({ wiki: await wikiJob(db, params), search: await searchJob(db) }),
	},
	{
		name: 'articles',
		cron: '25 */2 * * *',
		run: async (db) => ({ articles: await articlesJob(db), search: await searchJob(db) }),
	},
	{
		name: 'videos',
		cron: '40 6 * * *',
		run: async (db) => ({ videos: await videosJob(db), search: await searchJob(db) }),
	},
	{ name: 'reviews', cron: '35 5 * * 3', run: async (db) => reviewsJob(db) },
	{
		name: 'guides-ai',
		cron: '50 5 * * *',
		run: async (db, params) => ({ guides: await guidesAiJob(db, params), search: await searchJob(db) }),
	},
	{ name: 'search', run: async (db) => searchJob(db) },
	// gacha-dailies (Phase 9B): status and run history every 5 minutes (catches missed webhooks, stuck runs,
	// the after-maintenance run); stamina targets from the farming plan each morning before the usual run
	// time; inventory screenshots OCR'd after the VM captures them. All skip when DAILIES_URL is unset.
	{ name: 'dailies-poll', cron: '*/5 * * * *', run: async (db) => pollJob(db) },
	{ name: 'dailies-targets', cron: '35 3 * * *', run: async (db) => targetsJob(db) },
	{ name: 'dailies-inventory', run: async (db) => inventoryJob(db) },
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
