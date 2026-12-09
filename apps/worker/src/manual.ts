// Manual data entry (Phase 8.8) as ordinary sources: every sync of a kind includes 'manual-override' (wins
// every field) and 'manual-fallback' (fills a field only while no source has it). Admins write
// manual_entries from the web app; the merge step treats them like any other source, so provenance,
// domain events, alerts and the engine refresh all work unchanged.
import type { RecordKind, Source } from '@gp/core';
import { type Db, t } from '@gp/db';
import { emit } from '@gp/db/events';
import { and, type Column, eq, isNull } from 'drizzle-orm';
import { KINDS, keyOf, type Rec } from './kinds';

export type ManualMode = 'override' | 'fallback';
export const MANUAL_IDS = new Set(['manual-override', 'manual-fallback']);

export function activeEntries(db: Db, game: string, kind: string, mode?: ManualMode) {
	return db
		.select()
		.from(t.manualEntries)
		.where(
			and(
				eq(t.manualEntries.game, game),
				eq(t.manualEntries.kind, kind),
				isNull(t.manualEntries.retiredAt),
				...(mode ? [eq(t.manualEntries.mode, mode)] : []),
			),
		)
		.all();
}

/** The record a manual entry describes: its fields plus the key, taken from entityId when the kind has one key field. */
export function entryRecord(
	kind: RecordKind,
	game: string,
	e: {
		entityId: string;
		fields: Record<string, unknown>;
		createdAt: string;
		mode: string;
		note?: string | null;
	},
): Rec {
	const keys = KINDS[kind].keyFields;
	return {
		game,
		...(keys.length === 1 ? { [keys[0] as string]: e.entityId } : {}),
		...e.fields,
		provenance: {
			source: `manual-${e.mode}`,
			fetchedAt: e.createdAt,
			confidence: 'user',
			...(e.note ? { url: `note:${e.note}` } : {}),
		},
	} as Rec;
}

export function manualSource(db: Db, game: string, kind: RecordKind, mode: ManualMode): Source<unknown> {
	return {
		id: `manual-${mode}`,
		cadence: '@manual', // not scheduled: runs inside every sync of its kind and when an admin saves
		async run() {
			// Manual data is already stored, so there is nothing to snapshot.
			return {
				records: activeEntries(db, game, kind, mode).map((e) => entryRecord(kind, game, e)) as never[],
				raw: [],
			};
		},
	};
}

/**
 * After a real source's merge: a fallback whose fields are now all set by a real source is retired, with an
 * audit row and a manual.superseded event that says whether the values matched.
 */
export function retireSuperseded(db: Db, game: string, kind: RecordKind, merged: Map<string, Rec>) {
	const retired: number[] = [];
	for (const e of activeEntries(db, game, kind, 'fallback')) {
		const rec = merged.get(keyOf(kind, entryRecord(kind, game, e)));
		if (!rec) continue;
		const owners = rec.provenance.fieldSources ?? {};
		const fields = Object.keys(e.fields);
		if (!fields.every((f) => owners[f] && !MANUAL_IDS.has(owners[f]))) continue;
		const now = new Date().toISOString();
		db.update(t.manualEntries).set({ retiredAt: now }).where(eq(t.manualEntries.id, e.id)).run();
		const synced = Object.fromEntries(fields.map((f) => [f, rec[f]]));
		const matched = fields.every((f) => JSON.stringify(rec[f]) === JSON.stringify(e.fields[f]));
		db.insert(t.auditLog)
			.values({
				userId: null,
				action: 'manual.superseded',
				game,
				kind,
				entityId: e.entityId,
				before: e.fields,
				after: synced,
				at: now,
			})
			.run();
		emit(db, 'manual.superseded', { game, kind, entityId: e.entityId, manual: e.fields, synced, matched });
		retired.push(e.id);
	}
	return retired;
}

/**
 * Clearing an override hands its fields back: the record forgets that the override set them, so the next
 * sync's real sources can write them again.
 */
export function releaseFields(db: Db, game: string, kind: RecordKind, entityId: string, fields: string[]) {
	const spec = KINDS[kind];
	const cols = spec.table as unknown as Record<string, Column>;
	// The last key field holds the entity id (for catalog, the first is the item kind).
	const keyCol = cols[spec.keyFields[spec.keyFields.length - 1] as string] as Column;
	const where = and(eq(cols.game as Column, game), eq(keyCol, entityId));
	const rows = db.select().from(spec.table).where(where).all() as Rec[];
	for (const row of rows) {
		const fs = { ...(row.provenance.fieldSources ?? {}) };
		for (const f of fields) if (fs[f] === 'manual-override') delete fs[f];
		const provenance = { ...row.provenance, fieldSources: fs };
		db.update(spec.table)
			.set({ provenance } as never)
			.where(where)
			.run();
	}
}
