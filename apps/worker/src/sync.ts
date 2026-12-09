// The five-stage pipeline: fetch → snapshot → normalise → merge → emit. Each source runs on its own;
// a failing source marks itself degraded and leaves the last good data in place.
import type { GameAdapter, RecordKind, Source, SourceContext } from '@gp/core';
import { type Db, t } from '@gp/db';
import { and, eq, isNull } from 'drizzle-orm';
import { emitDiff } from './diff';
import { cacheIcons } from './icons';
import type { Rec } from './kinds';
import { activeEntries, MANUAL_IDS, manualSource, retireSuperseded } from './manual';
import { fillBannerStarts, loadExisting, mergeByPrecedence, upsert } from './merge';
import { emit, finishJob, markHealthy, markUnhealthy, noteWarning, saveSnapshot, startJob } from './store';

export interface SourceRun {
	source: string;
	kind: RecordKind;
	ok: boolean;
	count: number;
	changed: number;
	events: number;
	snapshots: number;
	warnings: string[];
	error?: string;
	/** Keys of the records the source returned (codes use these to age out missing codes). */
	keys: string[];
}

/** What sources may read: the game's characters and weapons as they are in the database right now. */
export function contextFor(db: Db, game: string): SourceContext {
	const characters = db
		.select({ id: t.characters.id, name: t.characters.name, kit: t.characters.kit })
		.from(t.characters)
		.where(eq(t.characters.game, game))
		.all()
		.map((c) => ({ id: c.id, name: c.name, ...(c.kit?.fullName ? { fullName: c.kit.fullName } : {}) }));
	const weapons = db
		.select({ id: t.weapons.id, name: t.weapons.name })
		.from(t.weapons)
		.where(eq(t.weapons.game, game))
		.all();
	return { known: { characters, weapons } };
}

/** Runs one source end-to-end. Never throws: failures are recorded in jobs and source_health. */
export async function runSource<K extends RecordKind>(
	db: Db,
	adapter: GameAdapter,
	kind: K,
	src: Source<unknown>,
): Promise<SourceRun> {
	const game = adapter.game;
	const job = startJob(db, `${game}:${kind}:${src.id}`);
	const run: SourceRun = {
		source: src.id,
		kind,
		ok: false,
		count: 0,
		changed: 0,
		events: 0,
		snapshots: 0,
		warnings: [],
		keys: [],
	};
	try {
		const { records, raw, unmatched = [] } = await src.run(contextFor(db, game));
		for (const r of raw) if (saveSnapshot(db, src.id, r.key, r.body)) run.snapshots++; // no-op when unchanged
		const before = loadExisting(db, game, kind);
		const { changed, incomplete } = mergeByPrecedence(kind, before, records as Rec[], adapter.precedence);
		upsert(db, kind, game, changed.values());
		// A real source that now provides what a manual fallback was standing in for retires that fallback.
		if (!MANUAL_IDS.has(src.id)) retireSuperseded(db, game, kind, new Map([...before, ...changed]));
		run.events = emitDiff(db, game, kind, before, changed);
		run.count = records.length;
		run.changed = changed.size;
		run.warnings = [...unmatched, ...incomplete];
		run.keys = (records as Rec[]).map((r) => String(r.code ?? r.id ?? ''));
		run.ok = true;
		markHealthy(db, src.id);
		if (run.warnings.length)
			noteWarning(db, src.id, `${run.warnings.length} unmatched: ${run.warnings.slice(0, 5).join('; ')}`);
		finishJob(db, job, {
			count: run.count,
			changed: run.changed,
			events: run.events,
			snapshots: run.snapshots,
			warnings: run.warnings,
		});
	} catch (e) {
		run.error = String(e);
		markUnhealthy(db, src.id, e); // last good data stays in place
		finishJob(db, job, undefined, e);
	}
	return run;
}

/**
 * Codes missing from every code source two syncs in a row are marked expired. Only runs when at least
 * one code source succeeded, so an outage never expires everything.
 */
export function ageCodes(db: Db, game: string, seen: Set<string>) {
	const open = db
		.select()
		.from(t.codes)
		.where(and(eq(t.codes.game, game), isNull(t.codes.expiredAt)))
		.all();
	for (const c of open) {
		if (seen.has(c.code)) {
			if (c.missedRuns)
				db.update(t.codes)
					.set({ missedRuns: 0 })
					.where(and(eq(t.codes.game, game), eq(t.codes.code, c.code)))
					.run();
			continue;
		}
		const missed = c.missedRuns + 1;
		const expiredAt = missed >= 2 ? new Date().toISOString() : null;
		db.update(t.codes)
			.set({ missedRuns: missed, expiredAt })
			.where(and(eq(t.codes.game, game), eq(t.codes.code, c.code)))
			.run();
		if (expiredAt) emit(db, 'code.expired', { game, code: c.code });
	}
}

/** Whether beta-data sources may run: any profile with settings.beta = true (the Settings toggle, Phase 6). */
export const betaEnabled = (db: Db) =>
	db
		.select({ s: t.profiles.settings })
		.from(t.profiles)
		.all()
		.some((p) => (p.s as { beta?: boolean })?.beta === true);
/** Optional sources are opted into with GP_ENABLE_SOURCES=id,id (Settings → Data sources writes it later). */
const optionalEnabled = (id: string) =>
	(process.env.GP_ENABLE_SOURCES ?? '')
		.split(',')
		.map((s) => s.trim())
		.includes(id);

export interface SyncOptions {
	only?: RecordKind[];
	skip?: RecordKind[];
	/** Only sources with these ids (jobs split one game's sources by cadence: news, meta, static…). */
	sources?: string[];
	icons?: boolean;
	log?: (line: string) => void;
}

/** Runs every source of a game in dependency order (the order of `adapter.sources`). */
export async function syncGame(db: Db, adapter: GameAdapter, o: SyncOptions = {}): Promise<SourceRun[]> {
	const log = o.log ?? (() => {});
	const runs: SourceRun[] = [];
	const beta = betaEnabled(db);
	for (const kind of Object.keys(adapter.sources) as RecordKind[]) {
		if (o.only && !o.only.includes(kind)) continue;
		if (o.skip?.includes(kind)) continue;
		const kindRuns: SourceRun[] = [];
		// Manual entries ride along with every sync of their kind, after the real sources. Their rank (not the
		// order) decides who wins a field; running last means an override of a few fields lands on a row the
		// sources have already made whole, instead of being dropped as an incomplete record.
		const sources = [
			...(adapter.sources[kind] as Source<unknown>[]),
			manualSource(db, adapter.game, kind, 'override'),
			manualSource(db, adapter.game, kind, 'fallback'),
		];
		for (const src of sources) {
			const manual = MANUAL_IDS.has(src.id);
			// A manual source with no entries has nothing to do; skip it quietly.
			if (
				manual &&
				!activeEntries(db, adapter.game, kind, src.id === 'manual-override' ? 'override' : 'fallback').length
			)
				continue;
			if (o.sources && !manual && !o.sources.includes(src.id)) continue;
			if (src.beta && !beta) continue;
			if (src.optional && !optionalEnabled(src.id)) continue;
			const started = Date.now();
			const r = await runSource(db, adapter, kind, src);
			kindRuns.push(r);
			log(
				r.ok
					? `${kind.padEnd(13)} ${src.id.padEnd(14)} ${String(r.count).padStart(4)} records, ${r.changed} changed, ${r.events} events, ${r.snapshots} snapshots${r.warnings.length ? `, ${r.warnings.length} warnings` : ''} (${((Date.now() - started) / 1000).toFixed(1)}s)`
					: `${kind.padEnd(13)} ${src.id.padEnd(14)} FAILED: ${r.error}`,
			);
		}
		runs.push(...kindRuns);
		if (kind === 'codes' && kindRuns.some((r) => r.ok))
			ageCodes(db, adapter.game, new Set(kindRuns.flatMap((r) => r.keys)));
		if (kind === 'banners' || kind === 'versions') {
			const filled = fillBannerStarts(db, adapter.game);
			if (filled.length)
				log(`banners       start times filled from the version update: ${filled.join(', ')}`);
		}
		if (o.icons !== false && (kind === 'characters' || kind === 'weapons' || kind === 'catalog')) {
			const rows = loadExisting(db, adapter.game, kind).values();
			const icons = await cacheIcons(adapter.game, kind, rows);
			if (icons.saved || icons.failed)
				log(`${kind.padEnd(13)} icons: ${icons.saved} saved, ${icons.failed} failed`);
		}
	}
	return runs;
}
