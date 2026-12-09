// Merging records from several sources. Each field remembers which source set it (provenance.fieldSources),
// so a lower-ranked source can fill a gap but never overwrite a higher-ranked one.
import type { RecordKind } from '@gp/core';
import { type Db, t } from '@gp/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { hasKey, KINDS, keyOf, type Rec } from './kinds';

/** Confidence order, best first; a merged record keeps the best confidence among its contributors. */
const CONFIDENCE = ['official', 'community', 'user', 'ocr', 'estimate', 'beta'];

const META = new Set(['provenance', 'updatedAt']);
/** A value that should not replace an existing one. */
const isEmpty = (v: unknown) =>
	v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** Every row of a kind for one game, keyed by keyOf. */
export function loadExisting(db: Db, game: string, kind: RecordKind): Map<string, Rec> {
	const spec = KINDS[kind];
	const table = spec.table as unknown as Record<string, unknown> & typeof t.characters;
	const rows = db.select().from(spec.table).where(eq(table.game, game)).all() as Record<string, unknown>[];
	return new Map(
		rows.map((row) => {
			const rec = spec.fromRow ? spec.fromRow(row) : (row as Rec);
			return [keyOf(kind, rec), rec];
		}),
	);
}

/**
 * Rank of a source for a field: its index in the precedence list, or after every listed source. Manual
 * entries (Phase 8) rank outside the lists: an override beats everything, a fallback loses to everything.
 */
function rank(precedence: Record<string, string[]>, field: string, source: string) {
	if (source === 'manual-override') return -1;
	if (source === 'manual-fallback') return Number.POSITIVE_INFINITY;
	const list = precedence[field];
	if (!list) return 0; // unlisted fields: newest non-empty value wins
	const i = list.indexOf(source);
	return i === -1 ? list.length : i;
}

/**
 * Combines incoming patches with existing rows. Starts from the existing row; for each field the incoming
 * value wins when its source ranks at or above the source that set the current value. Returns only the
 * records whose content changed, plus patches that could not become full rows.
 */
export function mergeByPrecedence(
	kind: RecordKind,
	before: Map<string, Rec>,
	incoming: Rec[],
	precedence: Record<string, string[]>,
): { changed: Map<string, Rec>; incomplete: string[] } {
	const spec = KINDS[kind];
	const work = new Map<string, Rec>();
	for (const patch of incoming) {
		if (!hasKey(kind, patch)) continue;
		const key = keyOf(kind, patch);
		const cur = work.get(key) ?? before.get(key);
		const src = patch.provenance.source;
		const merged: Rec = cur
			? { ...cur, provenance: { ...cur.provenance, fieldSources: { ...cur.provenance.fieldSources } } }
			: { provenance: { ...patch.provenance, fieldSources: {} } };
		const fieldSources = merged.provenance.fieldSources as Record<string, string>;
		for (const [field, value] of Object.entries(patch)) {
			if (META.has(field) || isEmpty(value)) continue;
			// Same value as now: keep whoever set it, so re-syncs do not shuffle field ownership.
			if (JSON.stringify(sortKeys(merged[field])) === JSON.stringify(sortKeys(value))) {
				fieldSources[field] ??= src;
				continue;
			}
			const setter = fieldSources[field] ?? cur?.provenance.source;
			if (
				merged[field] === undefined ||
				isEmpty(merged[field]) ||
				!setter ||
				rank(precedence, field, src) <= rank(precedence, field, setter)
			) {
				merged[field] = value;
				fieldSources[field] = src;
			}
		}
		// One provenance per record: every contributing source, the newest fetch time, the best confidence.
		const sources = [...new Set(Object.values(fieldSources))];
		const best =
			[merged.provenance.confidence, patch.provenance.confidence].sort(
				(a, b) => CONFIDENCE.indexOf(a) - CONFIDENCE.indexOf(b),
			)[0] ?? 'official';
		merged.provenance = {
			...merged.provenance,
			source: sources.join(' + ') || src,
			// ISO timestamps sort as text, so the later one is the last after sorting.
			fetchedAt:
				[patch.provenance.fetchedAt, merged.provenance.fetchedAt].sort().at(-1) ?? patch.provenance.fetchedAt,
			confidence: best,
			...(patch.provenance.url && !merged.provenance.url ? { url: patch.provenance.url } : {}),
			fieldSources,
		};
		work.set(key, merged);
	}
	const changed = new Map<string, Rec>();
	const incomplete: string[] = [];
	for (const [key, rec] of work) {
		for (const [f, v] of Object.entries(spec.defaults ?? {})) if (rec[f] === undefined) rec[f] = v;
		if (spec.required.some((f) => rec[f] === undefined || rec[f] === null)) {
			incomplete.push(
				`${kind} ${key}: missing ${spec.required.filter((f) => rec[f] === undefined || rec[f] === null).join(', ')}`,
			);
			continue;
		}
		const old = before.get(key);
		if (!old || !sameContent(old, rec)) changed.set(key, rec);
	}
	return { changed, incomplete };
}

/** Equal ignoring fetch times and update stamps, so an unchanged re-sync writes nothing. */
export function sameContent(a: Rec, b: Rec): boolean {
	const strip = (r: Rec) => {
		const { updatedAt: _u, provenance, ...rest } = r;
		const { fetchedAt: _f, ...p } = provenance;
		return JSON.stringify(sortKeys({ ...rest, provenance: p }));
	};
	return strip(a) === strip(b);
}
const sortKeys = (v: unknown): unknown =>
	Array.isArray(v)
		? v.map(sortKeys)
		: v && typeof v === 'object'
			? Object.fromEntries(
					Object.entries(v)
						.filter(([, x]) => x !== undefined && x !== null)
						.sort(([a], [b]) => a.localeCompare(b))
						.map(([k, x]) => [k, sortKeys(x)]),
				)
			: v;

/** Writes changed records in one transaction (insert, or update on the table's primary key). */
export function upsert(db: Db, kind: RecordKind, game: string, rows: Iterable<Rec>) {
	const spec = KINDS[kind];
	const table = spec.table as unknown as Record<string, never>;
	const target = ['game', ...spec.keyFields].map((f) => table[f]);
	db.transaction((tx) => {
		for (const rec of rows) {
			const row = {
				...(spec.toRow ? spec.toRow(rec) : rec),
				game,
				updatedAt: new Date().toISOString(),
			} as Record<string, unknown>;
			// Tables without an updated_at column ignore it; drop it so Drizzle does not complain.
			if (!('updatedAt' in table)) delete row.updatedAt;
			for (const k of Object.keys(row)) if (!(k in table)) delete row[k];
			tx.insert(spec.table)
				.values(row as never)
				.onConflictDoUpdate({ target: target as never, set: row as never })
				.run();
		}
	});
}

/** Banners announced as starting "after the version update" take that version's update time once known. */
export function fillBannerStarts(db: Db, game: string): string[] {
	// Which banners are about to get a start time, so the caller can report them.
	const pending = db
		.select({ id: t.banners.id })
		.from(t.banners)
		.innerJoin(
			t.versions,
			and(eq(t.versions.game, t.banners.game), eq(t.versions.version, t.banners.version)),
		)
		.where(and(eq(t.banners.game, game), sql`${t.banners.startAt} is null`))
		.all()
		.map((r) => r.id);
	if (!pending.length) return [];
	db.update(t.banners)
		.set({
			startAt: sql`(select ${t.versions.updateAt} from ${t.versions} where ${t.versions.game} = ${t.banners.game} and ${t.versions.version} = ${t.banners.version})`,
		})
		.where(
			and(
				eq(t.banners.game, game),
				sql`${t.banners.startAt} is null`,
				inArray(
					t.banners.version,
					db.select({ v: t.versions.version }).from(t.versions).where(eq(t.versions.game, game)),
				),
			),
		)
		.run();
	return pending;
}
