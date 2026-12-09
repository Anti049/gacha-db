// How each record kind maps to its table: the key that identifies a record within a game, which fields
// a full row needs, and row ↔ record conversion where the two differ. The merge and upsert code is
// generic over this registry, so a new kind is one entry here plus its table.
import type { RecordKind } from '@gp/core';
import { t } from '@gp/db';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

export type Rec = Record<string, unknown> & {
	provenance: {
		source: string;
		fetchedAt: string;
		confidence: string;
		url?: string;
		fieldSources?: Record<string, string>;
	};
};

export interface KindSpec {
	table: SQLiteTable;
	/** Primary-key columns besides `game`, in record field names. */
	keyFields: string[];
	/** Fields a row must have before it can be written; patches that never get them are reported. */
	required: string[];
	/** Values a new row takes for required fields no source gave (e.g. empty lists). */
	defaults?: Record<string, unknown>;
	/** Record → row columns (default: identity). */
	toRow?: (r: Rec) => Record<string, unknown>;
	/** Row → record (default: identity). */
	fromRow?: (row: Record<string, unknown>) => Rec;
}

export const KINDS: Record<RecordKind, KindSpec> = {
	characters: {
		table: t.characters,
		keyFields: ['id'],
		required: ['name', 'rarity', 'role', 'attribute', 'released'],
	},
	weapons: { table: t.weapons, keyFields: ['id'], required: ['name', 'rarity', 'role'] },
	versions: { table: t.versions, keyFields: ['version'], required: ['updateAt'] },
	banners: {
		table: t.banners,
		keyFields: ['id'],
		required: ['channelName', 'kind', 'featuredIds', 'featuredA', 'endAt', 'isRerun', 'version'],
		defaults: { featuredA: [], isRerun: false, startAt: null },
	},
	announcements: { table: t.announcements, keyFields: ['postId'], required: ['kind', 'subject', 'postedAt'] },
	events: {
		table: t.events,
		keyFields: ['id'],
		required: ['name', 'endAt', 'rewardTypes'],
		defaults: { rewardTypes: [], startAt: null },
		// The table stores the currency object as two columns.
		toRow: ({ premiumCurrency, ...r }) => {
			const pc = premiumCurrency as { amount: number; confidence: string } | undefined;
			return { ...r, currencyAmount: pc?.amount ?? null, currencyConfidence: pc?.confidence ?? null };
		},
		fromRow: ({ currencyAmount, currencyConfidence, ...row }) =>
			({
				...row,
				...(currencyAmount != null
					? { premiumCurrency: { amount: currencyAmount, confidence: currencyConfidence } }
					: {}),
			}) as Rec,
	},
	tiers: { table: t.tiers, keyFields: ['characterId', 'asOf'], required: ['tier', 'role'] },
	usage: {
		table: t.teamUsage,
		keyFields: ['mode', 'stage', 'members', 'asOf'],
		required: ['appearance'],
		// Members are a JSON list in the key: keep them sorted so one team always has one key.
		toRow: (r) => ({ ...r, members: [...(r.members as string[])].sort() }),
	},
	codes: { table: t.codes, keyFields: ['code'], required: ['rewards', 'firstSeen'] },
	catalog: { table: t.catalog, keyFields: ['kind', 'id'], required: ['name', 'data'] },
	builds: { table: t.builds, keyFields: ['characterId'], required: ['weapons', 'discSets', 'materials'] },
};

/** The key of a record within its game, e.g. "1601" or "Stage 5-1|shiyu|[...]|2026-11-11". */
export const keyOf = (kind: RecordKind, r: Record<string, unknown>) =>
	KINDS[kind].keyFields
		.map((f) => (Array.isArray(r[f]) ? JSON.stringify([...(r[f] as string[])].sort()) : String(r[f] ?? '')))
		.join('|');

/** True when every key field is present, so the patch can be placed. */
export const hasKey = (kind: RecordKind, r: Record<string, unknown>) =>
	KINDS[kind].keyFields.every((f) => r[f] !== undefined && r[f] !== null && r[f] !== '');
