// Source: Enka's static store on GitHub (agents, W-Engines, names, icon paths). The backbone of the
// character list: it gains every released agent shortly after a patch. No key; GitHub's limits only.
import type { Character, Patch, Source, Weapon } from '@gp/core';
import { getText } from '@gp/http';

const BASE = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/';
/** Enka serves icons from its own site; the path in the store is appended to this. */
export const ENKA_ASSETS = 'https://enka.network';

export interface EnkaAvatar {
	Name: string;
	Rarity: number;
	ProfessionType: string;
	ElementTypes: string[];
	Image: string;
	CircleIcon?: string;
	WeaponId?: number;
}
export interface EnkaWeapon {
	ItemName: string;
	Rarity: number;
	ProfessionType: string;
	ImagePath: string;
}

// Values seen in avatars.json (checked Dec 2026). New values are reported, not guessed.
export const PROFESSION: Record<string, string> = {
	Attack: 'Attack',
	Stun: 'Stun',
	Anomaly: 'Anomaly',
	Support: 'Support',
	Defense: 'Defense',
	Rupture: 'Rupture',
	Armorer: 'Armorer',
};
/** Base attributes; variants such as FireFrost map to their base plus a variant name. */
export const ELEMENT: Record<string, string> = {
	Physics: 'Physical',
	Fire: 'Fire',
	Ice: 'Ice',
	Elec: 'Electric',
	Ether: 'Ether',
	Wind: 'Wind',
	Lumen: 'Lumiflux',
};
export const VARIANT: Record<string, { base: string; name: string }> = {
	FireFrost: { base: 'Ice', name: 'Frost' },
	AuricEther: { base: 'Ether', name: 'Auric Ink' },
	ZhenZhenAssault: { base: 'Physical', name: 'Honed Edge' },
	GenesisFlare: { base: 'Fire', name: 'Genesis Flare' },
};
/** Enka rarity numbers: 4 = S, 3 = A, 2 = B (W-Engines only). */
const RANK: Record<number, string> = { 4: 'S', 3: 'A', 2: 'B' };

const prov = () => ({
	source: 'enka-store',
	fetchedAt: new Date().toISOString(),
	confidence: 'official' as const,
});

/** Parses avatars.json + locs.json. Unknown specialties or attributes are listed in `unmatched` and skipped. */
export function parseAvatars(avatarsRaw: string, locsRaw: string) {
	const avatars = JSON.parse(avatarsRaw) as Record<string, EnkaAvatar>;
	const en = (JSON.parse(locsRaw) as Record<string, Record<string, string>>).en ?? {};
	const records: Patch<Character>[] = [];
	const unmatched: string[] = [];
	const signatures: Record<string, string> = {}; // weapon id → agent id
	for (const [id, a] of Object.entries(avatars)) {
		const name = en[a.Name] ?? a.Name;
		const role = PROFESSION[a.ProfessionType];
		const variantKey = a.ElementTypes.find((e) => VARIANT[e]);
		const variant = variantKey ? VARIANT[variantKey] : undefined;
		const baseKey = a.ElementTypes.find((e) => ELEMENT[e]);
		const attribute = variant ? variant.base : baseKey ? ELEMENT[baseKey] : undefined;
		if (!role || !attribute) {
			unmatched.push(
				`enka agent ${name}: specialty ${a.ProfessionType}, attribute ${a.ElementTypes.join('/')}`,
			);
			continue;
		}
		if (a.WeaponId) signatures[String(a.WeaponId)] = id;
		records.push({
			game: 'zzz',
			id,
			name,
			rarity: RANK[a.Rarity] === 'S' ? 'S' : 'A',
			role,
			attribute,
			...(variant ? { attributeVariant: variant.name } : {}),
			iconUrl: ENKA_ASSETS + a.Image,
			released: true,
			provenance: prov(),
		});
	}
	return { records, unmatched, signatures };
}

/** Parses weapons.json; `signatures` (from parseAvatars) links each signature W-Engine to its agent. */
export function parseWeapons(weaponsRaw: string, locsRaw: string, signatures: Record<string, string> = {}) {
	const weapons = JSON.parse(weaponsRaw) as Record<string, EnkaWeapon>;
	const en = (JSON.parse(locsRaw) as Record<string, Record<string, string>>).en ?? {};
	const records: Patch<Weapon>[] = Object.entries(weapons).map(([id, w]) => ({
		game: 'zzz',
		id,
		name: en[w.ItemName] ?? w.ItemName,
		rarity: RANK[w.Rarity] ?? 'B',
		role: PROFESSION[w.ProfessionType] ?? w.ProfessionType,
		...(signatures[id] ? { signatureFor: signatures[id] } : {}),
		iconUrl: ENKA_ASSETS + w.ImagePath,
		provenance: prov(),
	}));
	return { records };
}

// Both sources read locs.json; fetch it once per run through this small cache.
let locsCache: { at: number; body: Promise<string> } | undefined;
const locs = () => {
	if (!locsCache || Date.now() - locsCache.at > 10 * 60_000)
		locsCache = { at: Date.now(), body: getText(`${BASE}locs.json`, { minGapMs: 300 }) };
	return locsCache.body;
};

export const enkaAvatars: Source<Character> = {
	id: 'enka-store',
	cadence: '0 4 * * *',
	async run() {
		const avatarsRaw = await getText(`${BASE}avatars.json`, { minGapMs: 300 });
		const locsRaw = await locs();
		const { records, unmatched } = parseAvatars(avatarsRaw, locsRaw);
		return {
			records,
			unmatched,
			raw: [
				{ key: 'avatars', body: avatarsRaw },
				{ key: 'locs', body: locsRaw },
			],
		};
	},
	parse: (raw) => parseAvatars(raw.need('avatars'), raw.need('locs')),
};

export const enkaWeapons: Source<Weapon> = {
	id: 'enka-store',
	cadence: '0 4 * * *',
	async run() {
		const [weaponsRaw, avatarsRaw, locsRaw] = [
			await getText(`${BASE}weapons.json`, { minGapMs: 300 }),
			await getText(`${BASE}avatars.json`, { minGapMs: 300 }),
			await locs(),
		];
		const { signatures } = parseAvatars(avatarsRaw, locsRaw);
		const { records } = parseWeapons(weaponsRaw, locsRaw, signatures);
		return { records, raw: [{ key: 'weapons', body: weaponsRaw }] };
	},
	parse(raw) {
		const { signatures } = parseAvatars(raw.need('avatars'), raw.need('locs'));
		return { records: parseWeapons(raw.need('weapons'), raw.need('locs'), signatures).records };
	},
};
