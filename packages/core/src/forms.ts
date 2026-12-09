// Form layout for manual data entry (Phase 8.8): which inputs the admin form shows for each kind. Kept beside
// the zod schemas (inputs.ts) so the two change together; the schema still has the final say on every value.
import { ATTRIBUTES, type ManualKind, ROLES } from './inputs';

export type FieldType = 'text' | 'longtext' | 'select' | 'boolean' | 'list' | 'datetime' | 'number' | 'json';

export interface FieldSpec {
	name: string;
	label: string;
	type: FieldType;
	options?: readonly string[];
	/** Needed when creating a record (an edit may set any subset). */
	required?: boolean;
	help?: string;
}

const icon: FieldSpec = {
	name: 'iconUrl',
	label: 'Icon',
	type: 'text',
	help: 'An uploaded image (/assets/…) or a URL',
};

export const MANUAL_FORMS: Record<ManualKind, FieldSpec[]> = {
	characters: [
		{
			name: 'id',
			label: 'ID',
			type: 'text',
			required: true,
			help: 'The in-game id, or a temporary slug such as "velina" until the id is known',
		},
		{ name: 'name', label: 'Name', type: 'text', required: true },
		{ name: 'rarity', label: 'Rank', type: 'select', options: ['S', 'A'], required: true },
		{ name: 'role', label: 'Specialty', type: 'select', options: ROLES, required: true },
		{ name: 'attribute', label: 'Attribute', type: 'select', options: ATTRIBUTES, required: true },
		{ name: 'attributeVariant', label: 'Attribute variant', type: 'text', help: 'e.g. Frost, Auric Ink' },
		{ name: 'faction', label: 'Faction', type: 'text' },
		{ name: 'released', label: 'Released', type: 'boolean', required: true },
		icon,
	],
	weapons: [
		{ name: 'id', label: 'ID', type: 'text', required: true },
		{ name: 'name', label: 'Name', type: 'text', required: true },
		{ name: 'rarity', label: 'Rank', type: 'select', options: ['S', 'A', 'B'], required: true },
		{ name: 'role', label: 'Specialty', type: 'select', options: ROLES, required: true },
		{ name: 'signatureFor', label: 'Signature for (agent id)', type: 'text' },
		{ name: 'effect', label: 'Effect', type: 'longtext' },
		icon,
	],
	banners: [
		{ name: 'id', label: 'ID', type: 'text', required: true, help: 'version:channel, e.g. 2.5:Sharp Edge' },
		{ name: 'channelName', label: 'Channel name', type: 'text', required: true },
		{ name: 'kind', label: 'Kind', type: 'select', options: ['character', 'weapon'], required: true },
		{ name: 'version', label: 'Version', type: 'text', required: true, help: 'e.g. 2.5' },
		{
			name: 'featuredIds',
			label: 'Featured S-rank ids',
			type: 'list',
			required: true,
			help: 'Comma-separated',
		},
		{ name: 'featuredA', label: 'Featured A-rank ids', type: 'list' },
		{
			name: 'startAt',
			label: 'Starts',
			type: 'datetime',
			help: 'Leave empty for "after the version update"',
		},
		{ name: 'endAt', label: 'Ends', type: 'datetime', required: true },
		{ name: 'isRerun', label: 'Rerun', type: 'boolean' },
		{ name: 'artUrl', label: 'Banner art', type: 'text', help: 'An uploaded image (/assets/…) or a URL' },
	],
	events: [
		{ name: 'id', label: 'ID', type: 'text', required: true },
		{ name: 'name', label: 'Name', type: 'text', required: true },
		{ name: 'startAt', label: 'Starts', type: 'datetime' },
		{ name: 'endAt', label: 'Ends', type: 'datetime', required: true },
		{ name: 'requirements', label: 'Requirements', type: 'longtext' },
		{ name: 'rewardTypes', label: 'Reward types', type: 'list' },
		{
			name: 'premiumCurrency',
			label: 'Polychromes',
			type: 'number',
			help: 'The event total; saved with confidence "user"',
		},
	],
	catalog: [
		{
			name: 'kind',
			label: 'Catalog kind',
			type: 'select',
			options: ['bangboo', 'disc', 'material', 'enemy'],
			required: true,
		},
		{ name: 'id', label: 'ID', type: 'text', required: true },
		{ name: 'name', label: 'Name', type: 'text', required: true },
		{ name: 'rarity', label: 'Rank', type: 'select', options: ['S', 'A', 'B'] },
		icon,
		{ name: 'data', label: 'Data (JSON)', type: 'json', help: 'Set bonuses, material sources, …' },
	],
};

/**
 * Turns submitted strings into typed values by each field's form type. Empty inputs are left out, so an
 * edit sets only what was filled in. Values that cannot be read (bad JSON, a non-number) are passed through as
 * strings, so the zod schema reports them by field name.
 */
export function parseForm(
	kind: ManualKind,
	raw: Record<string, string | undefined>,
): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const f of MANUAL_FORMS[kind]) {
		const v = raw[f.name]?.trim();
		if (f.type === 'boolean') {
			// A yes/no select (not a checkbox), so "not set" stays distinguishable from "no".
			if (v) out[f.name] = v === 'on' || v === 'true' || v === '1' || v === 'yes';
			continue;
		}
		if (!v) continue;
		switch (f.type) {
			case 'list':
				out[f.name] = v
					.split(/[,;|]/)
					.map((s) => s.trim())
					.filter(Boolean);
				break;
			case 'number': {
				const n = Number(v);
				out[f.name] = Number.isFinite(n) ? n : v;
				break;
			}
			case 'datetime': {
				// datetime-local inputs have no zone and no seconds; treat them as UTC (the form says so).
				const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) ? `${v}:00Z` : v;
				out[f.name] = iso;
				break;
			}
			case 'json':
				try {
					out[f.name] = JSON.parse(v);
				} catch {
					out[f.name] = v;
				}
				break;
			default:
				out[f.name] = v;
		}
	}
	// Events store Polychromes with a confidence; a hand-entered total is the user's.
	if (kind === 'events' && typeof out.premiumCurrency === 'number')
		out.premiumCurrency = { amount: out.premiumCurrency, confidence: 'user' };
	return out;
}
