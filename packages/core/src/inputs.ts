// Validation for manual data entry (Phase 8.8): one schema per kind, used by the admin forms and the
// CSV/JSON bulk import, so a manual record can never lack a required field. Cross-checks against the
// database (unknown character ids) happen in the admin action, which has the database.
import { z } from 'zod';

const iso = z.iso.datetime({ offset: true }).or(z.iso.datetime());
const nonEmpty = z.string().trim().min(1);

/** ZZZ's specialties and base attributes (other games add theirs in Phase 10). */
export const ROLES = ['Attack', 'Stun', 'Anomaly', 'Support', 'Defense', 'Rupture', 'Armorer'] as const;
export const ATTRIBUTES = ['Physical', 'Fire', 'Ice', 'Electric', 'Ether', 'Wind', 'Lumiflux'] as const;

export const CharacterInput = z.object({
	id: nonEmpty,
	name: nonEmpty,
	rarity: z.enum(['S', 'A']),
	role: z.enum(ROLES),
	attribute: z.enum(ATTRIBUTES),
	attributeVariant: z.string().trim().optional(),
	faction: z.string().trim().optional(),
	released: z.boolean(),
	iconUrl: z.string().trim().optional(),
	kit: z.object({ additionalAbility: z.string().optional() }).optional(),
});

export const WeaponInput = z.object({
	id: nonEmpty,
	name: nonEmpty,
	rarity: z.enum(['S', 'A', 'B']),
	role: z.enum(ROLES),
	signatureFor: z.string().trim().optional(),
	effect: z.string().optional(),
	iconUrl: z.string().trim().optional(),
});

export const BannerInput = z.object({
	id: nonEmpty, // `${version}:${channelName}`
	channelName: nonEmpty,
	kind: z.enum(['character', 'weapon']),
	featuredIds: z.array(nonEmpty).min(1),
	featuredA: z.array(nonEmpty).default([]),
	startAt: iso.nullish(), // null or left out = "after the version update"
	endAt: iso,
	isRerun: z.boolean().default(false),
	version: z.string().regex(/^\d+\.\d+$/),
	artUrl: z.string().trim().optional(),
});

export const EventInput = z.object({
	id: nonEmpty,
	name: nonEmpty,
	startAt: iso.nullish(), // left out = starts with the version / unknown
	endAt: iso,
	requirements: z.string().optional(),
	rewardTypes: z.array(z.string()).default([]),
	premiumCurrency: z.object({ amount: z.number().int().min(0), confidence: z.literal('user') }).optional(),
});

/** Bangboo, Drive Discs and materials share the catalog table. */
export const CatalogInput = z.object({
	kind: z.enum(['bangboo', 'disc', 'material', 'enemy']),
	id: nonEmpty,
	name: nonEmpty,
	rarity: z.enum(['S', 'A', 'B']).optional(),
	iconUrl: z.string().trim().optional(),
	data: z.record(z.string(), z.unknown()).default({}),
});

/** The schema for each manual-entry kind (the RecordKind it writes to). */
export const MANUAL_SCHEMAS = {
	characters: CharacterInput,
	weapons: WeaponInput,
	banners: BannerInput,
	events: EventInput,
	catalog: CatalogInput,
} as const;
export type ManualKind = keyof typeof MANUAL_SCHEMAS;

/**
 * Validates a manual entry. `partial` (setting a few fields of an existing record) checks only the fields
 * given; a new record must have every required field.
 */
export function validateManual(kind: ManualKind, fields: unknown, partial: boolean) {
	const schema = MANUAL_SCHEMAS[kind];
	return (partial ? schema.partial() : schema).safeParse(fields);
}
