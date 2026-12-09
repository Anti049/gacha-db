// Source: HoYoLAB's official wiki (HoYoWiki). Gives what Enka lacks: faction, each agent's Additional Ability
// condition, skills, Mindscapes, max-level stats, W-Engine effects, and the Drive Disc / Bangboo / material /
// enemy catalog. Wiki names are matched to Enka ids by normalised name; misses are logged, never guessed.
import type { CatalogItem, CatalogKind, Character, Patch, Source, Weapon } from '@gp/core';
import { getText } from '@gp/http';
import { matchName, norm, plain } from './text';

const LIST = 'https://sg-wiki-api.hoyolab.com/hoyowiki/zzz/wapi/get_entry_page_list';
const ENTRY = 'https://sg-wiki-api-static.hoyolab.com/hoyowiki/zzz/wapi/entry_page?entry_page_id=';
const HEADERS = { 'x-rpc-wiki_app': 'zzz', 'x-rpc-language': 'en-us', referer: 'https://wiki.hoyolab.com/' };
/** One wiki request at a time with this gap: a full sync reads ~400 entries, so stay gentle. */
const GAP = 800;

/** Wiki menu ids (from get_menus): Agents 8, W-Engines 11, Drives 12, Enemies 13, Materials 14, Bangboo 15. */
export const MENU = { agents: 8, weapons: 11, discs: 12, enemies: 13, materials: 14, bangboo: 15 } as const;

export interface WikiItem {
	entry_page_id: string;
	name: string;
	icon_url: string;
	/** List filters: for enemies, enemy_weakness / enemy_resistance hold the attributes ("Ether", "Fire"…). */
	filter_values?: Record<string, { values?: string[] } | undefined>;
}

/**
 * The HoYoWiki menus Phase 9D stores as generic entries (not agents, W-Engines or the catalog kinds).
 * `group` picks the Database tab: gameplay systems or NPCs & lore.
 */
export const ENTRY_MENUS = [
	{ id: 16, label: 'Resonium', group: 'systems' },
	{ id: 25, label: 'Gear', group: 'systems' },
	{ id: 17, label: 'Combat', group: 'systems' },
	{ id: 19, label: 'Hollow Exploration', group: 'systems' },
	{ id: 18, label: 'Business', group: 'systems' },
	{ id: 20, label: 'Arcade', group: 'systems' },
	{ id: 9, label: 'NPC', group: 'lore' },
	{ id: 21, label: 'District', group: 'lore' },
	{ id: 22, label: 'Faction', group: 'lore' },
	{ id: 23, label: 'City', group: 'lore' },
	{ id: 26, label: 'Ridu Encyclopedia', group: 'lore' },
] as const;
export type EntryMenu = (typeof ENTRY_MENUS)[number];

/** A generic wiki entry: its base-info fields, its text blocks and its first gallery picture (a link). */
export interface WikiEntryRecord {
	menuId: number;
	entryId: string;
	name: string;
	iconUrl: string | null;
	imageUrl: string | null;
	fields: { key: string; value: string }[];
	sections: { heading: string; text: string }[];
}
export interface WikiModule {
	name: string;
	components: { component_id: string; data: string }[];
}

const prov = () => ({
	source: 'hoyowiki',
	fetchedAt: new Date().toISOString(),
	confidence: 'official' as const,
});

/** Lists every entry in a menu, 30 per page, until the total is reached. */
export async function wikiList(menu: number): Promise<{ items: WikiItem[]; raw: string[] }> {
	const items: WikiItem[] = [];
	const raw: string[] = [];
	for (let page = 1; page < 50; page++) {
		const body = await getText(LIST, {
			method: 'POST',
			headers: HEADERS,
			body: { filters: [], menu_id: String(menu), page_num: page, page_size: 30, use_es: true },
			minGapMs: GAP,
		});
		raw.push(body);
		const d = (JSON.parse(body) as { data: { list: WikiItem[]; total: number } }).data;
		items.push(...d.list);
		if (items.length >= d.total || d.list.length < 30) break;
	}
	return { items, raw };
}

/** Fetches one entry's modules. */
export async function wikiEntry(id: string): Promise<{ modules: WikiModule[]; raw: string }> {
	const raw = await getText(ENTRY + encodeURIComponent(id), { headers: HEADERS, minGapMs: GAP });
	return { modules: entryModules(raw), raw };
}
export const entryModules = (raw: string) =>
	(JSON.parse(raw) as { data: { page: { modules: WikiModule[] } } }).data.page.modules;

/** Parses a component's JSON data by component id; undefined when absent or empty. */
export function comp<T>(mods: WikiModule[], id: string): T | undefined {
	for (const m of mods)
		for (const c of m.components)
			if (c.component_id === id && c.data && c.data.length > 2) return JSON.parse(c.data) as T;
	return undefined;
}

type BaseInfo = { list: { key: string; value: string[] }[] };

/**
 * Reads a baseInfo field. Labels sometimes come back in German even with en-us ("Seltenheit" = Rarity),
 * so callers pass every label they accept, and may pass a position to fall back on.
 * Link values like $[{"name": "…"}]$ become their names; "Coming soon" counts as empty.
 */
export function baseField(mods: WikiModule[], keys: string[], position?: number): string | undefined {
	const b = comp<BaseInfo>(mods, 'baseInfo');
	const row =
		b?.list.find((r) => keys.includes(r.key)) ?? (position !== undefined ? b?.list[position] : undefined);
	const v = row?.value?.[0];
	if (!v) return undefined;
	const link = v.match(/^\$(\[.*\])\$$/s);
	const text = link
		? (JSON.parse(link[1] ?? '[]') as { name: string }[]).map((x) => x.name).join(', ')
		: plain(v);
	return text && !/^coming soon$/i.test(text) ? text : undefined;
}

/** Agent entry → the fields the wiki owns. Placeholder skills (no title, no text) on new agents are skipped. */
export function parseAgentEntry(mods: WikiModule[], wikiName: string) {
	const kit: NonNullable<Character['kit']> = {
		fullName: wikiName,
		skills: [],
		mindscapes: [],
		stats: {},
		videos: [],
	};
	const faction = baseField(mods, ['Faction', 'Fraktion']);
	const version = baseField(mods, ['Version Released']);
	const sig = baseField(mods, ['Signature W-Engine']);
	if (version) kit.version = version;
	if (sig) kit.signatureWeapon = sig;
	const talent = comp<{ list: { title: string; children?: { title: string; desc: string }[] }[] }>(
		mods,
		'agent_talent',
	);
	for (const g of talent?.list ?? [])
		for (const ch of g.children ?? []) {
			const text = plain(ch.desc);
			if (!ch.title && !text) continue;
			kit.skills?.push({ group: g.title, name: ch.title, text });
			if (/^Additional Ability/i.test(ch.title)) kit.additionalAbility = text;
			if (/^Core Passive/i.test(ch.title)) kit.coreName = ch.title.replace(/^Core Passive:\s*/i, '');
		}
	const ms = comp<{ list: { name: string; desc: string }[] }>(mods, 'summaryList');
	kit.mindscapes = (ms?.list ?? [])
		.slice(0, 6)
		.map((m) => ({ name: m.name, text: plain(m.desc).split('\n\n')[0] ?? '' }));
	// Max-level stats: the "After" column of the last breakthrough row.
	const asc = comp<{ list: { combatList: { key: string; values: string[] }[] }[] }>(mods, 'ascension');
	for (const row of asc?.list.at(-1)?.combatList ?? [])
		if (row.key && kit.stats) kit.stats[row.key] = row.values.at(-1) ?? '';
	// Official videos (links only).
	const vids = comp<{ list: { name: string; videos: { title: string; url: string; img: string }[] }[] }>(
		mods,
		'video_collection',
	);
	kit.videos = (vids?.list ?? [])
		.flatMap((g) => g.videos.map((v) => ({ group: g.name, title: v.title, url: v.url, img: v.img })))
		.slice(0, 8);
	return { faction, kit };
}

/** "16% / 17.5% / 19% / 20.5% / 22%" (with optional spaces) — one value per refinement R1–R5. */
const FIVE =
	/(\d+(?:\.\d+)?%?)\s*\/\s*(\d+(?:\.\d+)?%?)\s*\/\s*(\d+(?:\.\d+)?%?)\s*\/\s*(\d+(?:\.\d+)?%?)\s*\/\s*(\d+(?:\.\d+)?%?)/g;

/** Splits an effect that lists all five refinement values inline into five texts; [] when it does not. */
export function splitRefinements(text: string): string[] {
	if (!new RegExp(FIVE.source).test(text)) return [];
	return [1, 2, 3, 4, 5].map((r) => text.replace(FIVE, (...m) => String(m[r])));
}

/** W-Engine entry → effect, refinements and stats. */
export function parseWeaponEntry(mods: WikiModule[]) {
	const out: Partial<Weapon> = {};
	const version = baseField(mods, ['Version Released']);
	if (version) out.version = version;
	const skill = comp<{ skill_name: string; skill_desc: string }>(mods, 'equipment_skill');
	if (skill) {
		out.effectName = skill.skill_name;
		// The wiki appends "*Stats shown are at Base level." to entries that list R1 values only.
		const text = plain(skill.skill_desc)
			.replace(/\n*\*Stats (?:are )?shown.*$/s, '')
			.trim();
		out.effect = text;
		out.refinements = splitRefinements(text);
	}
	const asc = comp<{ list: { combatList: { key: string; values: string[] }[] }[] }>(mods, 'ascension');
	out.stats = (asc?.list.at(-1)?.combatList ?? [])
		.filter((r) => r.key)
		.map((r) => ({ label: r.key, value: r.values.at(-1) ?? '' }));
	return out;
}

/** HTML from a "customize" module → text blocks split at headings; each table row becomes "cell: cell". */
function htmlText(html: string): { heading: string; text: string }[] {
	const rows = html.replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, row: string) => {
		const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
			.map((c) =>
				// A heading inside a cell names the row's item ("[Mobile] Energy-Saving Vehicle: When…").
				plain((c[1] ?? '').replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '$1: ')).replace(/\s*\n\s*/g, ' '),
			)
			.filter(Boolean);
		// Header rows ("Resonia | Description") carry no information once the rows are joined.
		if (cells.length > 1 && cells.every((c) => c.length < 16)) return '';
		return `<p>${cells.join(': ')}</p>`;
	});
	const out: { heading: string; text: string }[] = [];
	// The text before the first heading belongs to an untitled block.
	const parts = rows.split(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
	for (let i = 0; i < parts.length; i += 2) {
		const heading = i === 0 ? '' : plain(parts[i - 1] ?? '');
		const text = plain((parts[i] ?? '').replace(/<\/(p|li)>/gi, '\n'))
			.replace(/\n{2,}/g, '\n')
			.trim();
		if (text) out.push({ heading, text: text.slice(0, 6000) });
	}
	return out;
}

/** A base-info value as text: link lists like $[{"name": "…"}]$ become their names. */
function fieldText(v: string): string {
	const link = v.match(/^\$(\[.*\])\$$/s);
	if (!link) return plain(v);
	try {
		return (JSON.parse(link[1] ?? '[]') as { name: string }[]).map((x) => x.name).join(', ');
	} catch {
		return '';
	}
}

/** Any entry of the generic menus → fields, text blocks and a picture link. Empty "customize" modules are skipped. */
export function parseWikiEntry(menuId: number, item: WikiItem, mods: WikiModule[]): WikiEntryRecord {
	const b = comp<BaseInfo>(mods, 'baseInfo');
	const fields = (b?.list ?? [])
		.filter((r) => r.key && r.key !== 'Name')
		.map((r) => ({ key: r.key, value: fieldText(r.value?.[0] ?? '') }))
		.filter((r) => r.value && !/^coming soon$/i.test(r.value));
	const sections: { heading: string; text: string }[] = [];
	const research = comp<{ list: { title: string; desc: string }[] }>(mods, 'textual_research');
	for (const r of research?.list ?? []) {
		const text = plain(r.desc);
		if (text) sections.push({ heading: r.title, text });
	}
	for (const m of mods)
		for (const c of m.components) {
			if (c.component_id !== 'customize' || c.data.length < 20) continue;
			// customize data is either raw HTML or {"data": "<html>"}.
			let html = c.data;
			try {
				html = (JSON.parse(c.data) as { data?: string }).data ?? '';
			} catch {}
			for (const blk of htmlText(html))
				sections.push({ heading: blk.heading || m.name || item.name, text: blk.text });
		}
	const gallery = comp<{ list: { img: string }[] }>(mods, 'gallery_character');
	return {
		menuId,
		entryId: item.entry_page_id,
		name: plain(item.name),
		iconUrl: item.icon_url || null,
		imageUrl: gallery?.list?.[0]?.img || null,
		fields,
		sections,
	};
}

/** Lists and reads every entry of the generic menus (a few hundred calls at the polite gap). */
export async function fetchWikiEntries(
	menus: readonly EntryMenu[] = ENTRY_MENUS,
	skip: (menuId: number, item: WikiItem) => boolean = () => false,
): Promise<WikiEntryRecord[]> {
	const out: WikiEntryRecord[] = [];
	for (const m of menus) {
		const { items } = await wikiList(m.id);
		for (const it of items) {
			if (skip(m.id, it)) continue;
			const { modules } = await wikiEntry(it.entry_page_id);
			out.push(parseWikiEntry(m.id, it, modules));
		}
	}
	return out;
}

/** Catalog entry → item. Field positions are used as a fallback because labels may be German. */
export function parseCatalogEntry(kind: CatalogKind, item: WikiItem, mods: WikiModule[]): Patch<CatalogItem> {
	const base: Patch<CatalogItem> = {
		game: 'zzz',
		kind,
		id: item.entry_page_id,
		name: item.name,
		iconUrl: item.icon_url,
		data: {},
		provenance: prov(),
	};
	const rarity = baseField(mods, ['Rarity', 'Seltenheit'], kind === 'material' ? undefined : 1);
	if (rarity && /^[SAB]$/.test(rarity)) base.rarity = rarity;
	if (kind === 'disc')
		base.data = {
			twoPiece: baseField(mods, ['2-Pieces:', '2-Piece', '2-Pieces', '2-teilig:'], 2) ?? '',
			fourPiece: baseField(mods, ['4-Pieces:', '4-Piece', '4-Pieces', '4-teilig:'], 3) ?? '',
		};
	if (kind === 'bangboo') {
		const talent = comp<{ list: { title: string; desc: string }[] }>(mods, 'talent');
		base.data = { skills: (talent?.list ?? []).map((s) => ({ name: s.title, text: plain(s.desc) })) };
	}
	if (kind === 'material')
		base.data = { obtain: (baseField(mods, ['Obtain', 'Erhalt']) ?? '').split('\n').filter(Boolean) };
	if (kind === 'enemy') {
		// Weakness and resistance live on the list item's filters, not in the entry; the rest is base info.
		const fv = item.filter_values ?? {};
		const intel = comp<{ list: { title: string; desc: string }[] }>(mods, 'textual_research');
		base.data = {
			weakness: fv.enemy_weakness?.values ?? [],
			resistance: fv.enemy_resistance?.values ?? [],
			faction: baseField(mods, ['Faction', 'Fraktion']) ?? null,
			type: baseField(mods, ['Type', 'Typ']) ?? null,
			version: baseField(mods, ['Version Released']) ?? null,
			intel: (intel?.list ?? []).map((x) => ({ title: x.title, text: plain(x.desc) })).filter((x) => x.text),
		};
	}
	return base;
}

// ── Sources ──

/** Agents: wiki details joined to Enka ids already in the database. Runs after enka-store. */
export const hoyowikiAgents: Source<Character> = {
	id: 'hoyowiki',
	cadence: '30 4 * * *',
	async run(ctx) {
		const { items, raw: listRaw } = await wikiList(MENU.agents);
		const records: Patch<Character>[] = [];
		const unmatched: string[] = [];
		const raw = listRaw.map((body, i) => ({ key: `list:${MENU.agents}:${i + 1}`, body }));
		for (const it of items) {
			const known = matchName(it.name, ctx.known.characters);
			if (!known) {
				unmatched.push(`hoyowiki agent: ${it.name}`);
				continue;
			}
			const entry = await wikiEntry(it.entry_page_id);
			raw.push({ key: `entry:${it.entry_page_id}`, body: entry.raw });
			const { faction, kit } = parseAgentEntry(entry.modules, it.name);
			records.push({ game: 'zzz', id: known.id, ...(faction ? { faction } : {}), kit, provenance: prov() });
		}
		return { records, raw, unmatched };
	},
};

/** W-Engines: effect text, R1–R5 and stats for S and A ranks (B ranks have no wiki entry). */
export const hoyowikiWeapons: Source<Weapon> = {
	id: 'hoyowiki',
	cadence: '30 4 * * *',
	async run(ctx) {
		const { items, raw: listRaw } = await wikiList(MENU.weapons);
		const records: Patch<Weapon>[] = [];
		const unmatched: string[] = [];
		const raw = listRaw.map((body, i) => ({ key: `list:${MENU.weapons}:${i + 1}`, body }));
		for (const it of items) {
			const known = ctx.known.weapons.find((w) => norm(w.name) === norm(it.name));
			if (!known) {
				unmatched.push(`hoyowiki w-engine: ${it.name}`);
				continue;
			}
			const entry = await wikiEntry(it.entry_page_id);
			raw.push({ key: `entry:${it.entry_page_id}`, body: entry.raw });
			records.push({ game: 'zzz', id: known.id, ...parseWeaponEntry(entry.modules), provenance: prov() });
		}
		return { records, raw, unmatched };
	},
};

const CATALOG_MENUS: [CatalogKind, number][] = [
	['disc', MENU.discs],
	['bangboo', MENU.bangboo],
	['material', MENU.materials],
	['enemy', MENU.enemies],
];

/** Drive Discs, Bangboo, materials and enemies for the Database page. */
export const hoyowikiCatalog: Source<CatalogItem> = {
	id: 'hoyowiki',
	cadence: '45 4 * * 1', // weekly: these change only with a version
	async run() {
		const records: Patch<CatalogItem>[] = [];
		const raw: { key: string; body: string }[] = [];
		for (const [kind, menu] of CATALOG_MENUS) {
			const { items, raw: listRaw } = await wikiList(menu);
			listRaw.forEach((body, i) => {
				raw.push({ key: `list:${menu}:${i + 1}`, body });
			});
			for (const it of items) {
				// Enemies and materials need only the list data plus one detail call each for obtain/rarity.
				const entry = await wikiEntry(it.entry_page_id);
				raw.push({ key: `entry:${it.entry_page_id}`, body: entry.raw });
				records.push(parseCatalogEntry(kind, it, entry.modules));
			}
		}
		return { records, raw };
	},
};

/** Lightweight wiki lookup used by tests and the Database page: the list JSON alone. */
export const parseWikiList = (raw: string) => (JSON.parse(raw) as { data: { list: WikiItem[] } }).data.list;
