// View builders: stored rows → the plain view models the page components render. Functions of a reader
// only, so the same screens work on the server and offline.
import type { Banner, Build, CatalogKind, Character, TeamListEntry, Weapon } from '@gp/core';
import type { GameReader } from './reader';

export interface CharacterCard {
	id: string;
	name: string;
	rarity: string;
	role: string;
	attribute: string;
	attributeVariant: string | null;
	faction: string | null;
	iconUrl: string | null;
	tier: string | null;
	released: boolean;
	version: string | null;
	owned: boolean;
	rank: number | null;
	level: number | null;
	wanted: boolean;
	planned: boolean;
	withWeapon: boolean;
}

/** Release order: versions descending, then id descending (newer agents have larger ids). */
const versionKey = (v: string | null | undefined) =>
	v
		? v
				.split('.')
				.map((n) => n.padStart(3, '0'))
				.join('.')
		: '000';

export async function rosterView(r: GameReader): Promise<{ cards: CharacterCard[] }> {
	const [chars, tiers, roster, wish] = await Promise.all([
		r.characters(),
		r.tiers(),
		r.roster(),
		r.wishlist(),
	]);
	const own = new Map(roster.map((x) => [x.characterId, x]));
	const w = new Map(wish.map((x) => [x.characterId, x]));
	const cards = chars.map(
		(c): CharacterCard => ({
			id: c.id,
			name: c.name,
			rarity: c.rarity,
			role: c.role,
			attribute: c.attribute,
			attributeVariant: c.attributeVariant ?? null,
			faction: c.faction ?? null,
			iconUrl: c.iconUrl ?? null,
			tier: tiers[c.id] ?? null,
			released: c.released,
			version: c.kit?.version ?? null,
			owned: own.has(c.id),
			rank: own.get(c.id)?.rank ?? null,
			level: own.get(c.id)?.level ?? null,
			wanted: w.get(c.id)?.wanted ?? false,
			planned: w.get(c.id)?.planned ?? false,
			withWeapon: w.get(c.id)?.withWeapon ?? false,
		}),
	);
	cards.sort(
		(a, b) => versionKey(b.version).localeCompare(versionKey(a.version)) || Number(b.id) - Number(a.id),
	);
	return { cards };
}

export interface BuildScoreView {
	total: number;
	parts: { label: string; pts: number; max: number; hint?: string }[];
}

export async function agentView(r: GameReader, id: string) {
	const [chars, weapons, tiers, roster, wish, teamsOwned, teamsProj, usage, builds] = await Promise.all([
		r.characters(),
		r.weapons(),
		r.tiers(),
		r.roster(),
		r.wishlist(),
		r.teams('owned'),
		r.teams('projected'),
		r.usage(),
		r.builds?.() ?? Promise.resolve([] as Build[]),
	]);
	const c = chars.find((x) => x.id === id);
	if (!c) return null;
	const owned = roster.find((x) => x.characterId === id) ?? null;
	const names = Object.fromEntries(chars.map((x) => [x.id, x.name]));
	const icons = Object.fromEntries(chars.map((x) => [x.id, x.iconUrl ?? null]));
	const build = builds.find((b) => b.characterId === id) ?? null;
	const signature = weapons.find((w) => w.signatureFor === id) ?? null;
	const myWeapon = owned?.weaponId ? (weapons.find((w) => w.id === owned.weaponId) ?? null) : null;
	const teams = [...teamsOwned, ...teamsProj.filter((t) => t.projected)]
		.filter((t) => t.ids.includes(id))
		.slice(0, 6);
	const usedIn = usage
		.filter((u) => u.members.includes(id))
		.sort((a, b) => b.appearance - a.appearance)
		.slice(0, 6);
	const buildScore = owned
		? (((await r.engine?.('builds', id)) as BuildScoreView | undefined) ?? null)
		: null;
	// What pulling this agent (or its next Mindscape) adds to your endgame picks, from the priority list.
	const priority = (
		((await r.engine?.('priority', 'agents')) ?? []) as { id: string; gain: number; duplicate: boolean }[]
	).find((p) => p.id === id);
	return {
		gain: priority ? { points: priority.gain, duplicate: priority.duplicate } : null,
		weaponByName: Object.fromEntries(
			weapons.map((w) => [w.name, { id: w.id, rarity: w.rarity, iconUrl: w.iconUrl ?? null }]),
		),
		character: c,
		tier: tiers[id] ?? null,
		owned,
		wish: wish.find((x) => x.characterId === id) ?? null,
		build,
		buildScore,
		signature,
		myWeapon,
		teams,
		usedIn,
		names,
		icons,
		weaponIdByName: Object.fromEntries(weapons.map((w) => [w.name, w.id])),
	};
}

export async function teamView(r: GameReader, pool: 'owned' | 'projected') {
	const [teams, chars, roster, tiers] = await Promise.all([
		r.teams(pool),
		r.characters(),
		r.roster(),
		r.tiers(),
	]);
	const owned = new Set(roster.map((x) => x.characterId));
	return {
		pool,
		teams,
		characters: chars.map((c) => ({
			id: c.id,
			name: c.name,
			role: c.role,
			attribute: c.attribute,
			attributeVariant: c.attributeVariant ?? null,
			rarity: c.rarity,
			iconUrl: c.iconUrl ?? null,
			released: c.released,
			owned: owned.has(c.id),
			tier: tiers[c.id] ?? null,
		})),
	};
}

/** Banners that have not ended, soonest end first. */
export const openBanners = (banners: Banner[], now = new Date().toISOString()) =>
	banners.filter((b) => b.endAt > now).sort((a, b) => a.endAt.localeCompare(b.endAt));

export async function pullsView(r: GameReader) {
	const [account, banners, chars, weapons] = await Promise.all([
		r.account(),
		r.banners(),
		r.characters(),
		r.weapons(),
	]);
	const name = (id: string) =>
		chars.find((c) => c.id === id)?.name ??
		weapons.find((w) => w.id === id)?.name ??
		id.replace(/^name:/, '');
	return {
		account,
		banners: openBanners(banners).map((b) => ({
			...b,
			featuredNames: b.featuredIds.map(name),
			featuredANames: b.featuredA.map(name),
		})),
		plan: ((await r.engine?.('plan', 'current')) ?? null) as {
			startPulls: number;
			income: { at: string; pulls: number; label: string; confidence: string }[];
			targets: {
				id: string;
				label: string;
				success: number;
				agentSuccess: number;
				medianSpent: number;
				expectedLeft: number;
			}[];
		} | null,
		odds: ((await r.engine?.('odds', 'current')) ?? null) as {
			pity: Record<string, { pity: number; guaranteed: boolean }>;
			agent: { expected: number; worst: number };
			weapon: { expected: number; worst: number };
		} | null,
		priority: (
			((await r.engine?.('priority', 'agents')) ?? []) as {
				id: string;
				gain: number;
				banner: string | null;
				expectedPulls: number;
				worstCase: number;
				duplicate: boolean;
			}[]
		).map((p) => ({ ...p, name: name(p.id) })),
	};
}

/**
 * The Dashboard (mockup ZZZ-Dashboard.dc.html): banners now showing and next, agents announced without a
 * banner yet, the best squads for the current roster (or with planned agents), the endgame picks, pull
 * priority and redemption codes.
 */
export async function dashboardView(r: GameReader, pool: 'owned' | 'projected' = 'owned') {
	const [pulls, owned, projected, chars, tiers, synced, usage, wish, version, codes, announced] =
		await Promise.all([
			pullsView(r),
			r.teams('owned'),
			r.teams('projected'),
			r.characters(),
			r.tiers(),
			r.syncedAt(),
			r.usage(),
			r.wishlist(),
			r.version?.() ?? Promise.resolve(null),
			r.codes?.() ?? Promise.resolve([]),
			r.announced?.() ?? Promise.resolve([]),
		]);
	const wanted = new Set(wish.filter((w) => w.wanted).map((w) => w.characterId));
	const card = (id: string) => {
		const c = chars.find((x) => x.id === id);
		return {
			id,
			name: c?.name ?? id.replace(/^name:/, ''),
			iconUrl: c?.iconUrl ?? null,
			attribute: c?.attribute ?? null,
			role: c?.role ?? null,
			variant: c?.attributeVariant ?? null,
			faction: c?.faction ?? null,
			tier: tiers[id] ?? null,
			wanted: wanted.has(id),
		};
	};
	const now = new Date().toISOString();
	const agentBanners = pulls.banners.filter((b) => b.kind === 'character');
	const onAir = agentBanners.filter((b) => !b.startAt || b.startAt <= now);
	const next = agentBanners.filter((b) => b.startAt && b.startAt > now);
	const withBanner = new Set(agentBanners.flatMap((b) => b.featuredIds.map((id) => card(id).name)));
	/** A team's usage line: its share of clears in the newest stats, the busiest stage first. */
	const usageOf = (ids: string[]) => {
		const key = [...ids].sort().join('+');
		return (
			usage
				.filter((u) => [...u.members].sort().join('+') === key)
				.sort((a, b) => b.appearance - a.appearance)[0] ?? null
		);
	};
	const team = (t: TeamListEntry) => {
		const u = usageOf(t.ids);
		return {
			...t,
			members: t.ids.map(card),
			usage: u ? { appearance: u.appearance, stage: u.stage, mode: u.mode } : null,
		};
	};
	const bestOwned = owned[0]?.total ?? 0;
	const projectedTop = projected.find((t) => t.projected) ?? null;
	const endgame = async (key: string) =>
		(await r.engine?.('endgame', key)) as { teams: TeamListEntry[]; total: number } | undefined;
	const [shiyu, assault] = await Promise.all([endgame('shiyu'), endgame('deadly-assault')]);
	return {
		version,
		syncedAt: synced,
		pool,
		onAir: onAir.map((b) => ({ ...b, featured: b.featuredIds.map(card) })),
		next: next.slice(0, 2).map((b) => ({ ...b, featured: b.featuredIds.map(card) })),
		announced: announced
			.filter((a) => ![...withBanner].some((n) => a.name.includes(n)))
			.slice(0, 4)
			.map((a) => ({
				...a,
				card: chars.find((c) => c.name === a.name)
					? card((chars.find((c) => c.name === a.name) as Character).id)
					: null,
			})),
		teams: owned.slice(0, 4).map(team),
		projected: projectedTop ? { ...team(projectedTop), gain: projectedTop.total - bestOwned } : null,
		best: owned[0] ? { ...owned[0], members: owned[0].ids.map(card) } : null,
		endgame: {
			shiyu: shiyu
				? { total: shiyu.total, teams: shiyu.teams.map((t) => t.ids.map((id) => card(id).name)) }
				: null,
			assault: assault
				? { total: assault.total, teams: assault.teams.map((t) => t.ids.map((id) => card(id).name)) }
				: null,
		},
		priority: pulls.priority.slice(0, 4).map((p) => {
			const b = pulls.banners.find((x) => x.id === p.banner);
			const tag = b
				? b.startAt && b.startAt > now
					? new Date(b.startAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()
					: b.isRerun
						? 'RERUN'
						: 'LIVE'
				: 'ANNOUNCED';
			return { ...p, card: card(p.id), tag };
		}),
		pity: pulls.odds?.pity?.agent?.pity ?? null,
		onHand: pulls.plan?.startPulls ?? null,
		plan: pulls.plan,
		account: pulls.account,
		codes: codes.slice(0, 3),
	};
}

export type DatabaseKind = 'weapons' | 'discs' | 'bangboo' | 'materials' | 'enemies';
/** Phase 9C Database tabs read from the knowledge tables by the host app (not through GameReader). */
export type KnowledgeKind = 'story' | 'missions' | 'terms' | 'systems' | 'lore' | 'banners';
const CATALOG_OF: Record<Exclude<DatabaseKind, 'weapons'>, CatalogKind> = {
	discs: 'disc',
	bangboo: 'bangboo',
	materials: 'material',
	enemies: 'enemy',
};

/** An agent attribute as the wiki names enemy weaknesses: variants fold into their base attribute. */
export function baseAttribute(attr: string | null | undefined): string {
	const a = (attr ?? '').toLowerCase();
	return (
		{ frost: 'ice', 'honed edge': 'physical', 'auric ink': 'ether', electric: 'electric', elec: 'electric' }[
			a
		] ?? a
	);
}

export interface DatabaseItem {
	id: string;
	name: string;
	rarity: string | null;
	type: string | null;
	iconUrl: string | null;
	detail: Record<string, unknown>;
}

/**
 * The Database page: one kind's items, the selected item, and the agents recommended for it. The inversion
 * of builds (item → agents) is computed here from the builds list.
 */
export async function databaseView(r: GameReader, kind: DatabaseKind, id: string | null) {
	const [chars, roster, builds] = await Promise.all([
		r.characters(),
		r.roster(),
		r.builds?.() ?? Promise.resolve([] as Build[]),
	]);
	let items: DatabaseItem[];
	if (kind === 'weapons') {
		const weapons: Weapon[] = await r.weapons();
		items = weapons
			.filter((w) => w.rarity !== 'B')
			.map((w) => ({
				id: w.id,
				name: w.name,
				rarity: w.rarity,
				type: w.role,
				iconUrl: w.iconUrl ?? null,
				detail: {
					effectName: w.effectName,
					effect: w.effect,
					refinements: w.refinements ?? [],
					stats: w.stats ?? [],
					signatureFor: w.signatureFor ?? null,
				},
			}));
	} else {
		const cat = (await r.catalog?.(CATALOG_OF[kind])) ?? [];
		items = cat.map((c) => ({
			id: c.id,
			name: c.name,
			rarity: c.rarity ?? null,
			// Enemies carry the wiki's type (Organic, Ethereal, Robot…), which feeds the Type filter.
			type: kind === 'enemies' ? ((c.data as { type?: string | null }).type ?? null) : null,
			iconUrl: c.iconUrl ?? null,
			detail: c.data,
		}));
	}
	items.sort((a, b) => (a.rarity ?? 'Z').localeCompare(b.rarity ?? 'Z') || a.name.localeCompare(b.name));
	const selected = items.find((i) => i.id === id) ?? items[0] ?? null;
	const owned = new Set(roster.map((x) => x.weaponId).filter(Boolean));
	const name = (cid: string) => chars.find((c) => c.id === cid);
	let recommended: {
		id: string;
		name: string;
		iconUrl: string | null;
		position: string;
		attribute?: string;
		note?: string;
	}[] = [];
	if (selected && kind === 'weapons')
		recommended = builds.flatMap((b) => {
			const i = b.weapons.indexOf(selected.name);
			const c = name(b.characterId);
			return i >= 0 && c
				? [
						{
							id: c.id,
							name: c.name,
							iconUrl: c.iconUrl ?? null,
							attribute: c.attribute,
							position: `#${i + 1}`,
							note:
								selected.detail && (selected.detail as { signatureFor?: string }).signatureFor === c.id
									? 'Signature'
									: `of ${b.weapons.length} W-Engines in the guide`,
						},
					]
				: [];
		});
	if (selected && kind === 'discs')
		recommended = builds.flatMap((b) => {
			const c = name(b.characterId);
			if (!c) return [];
			if (b.discSets.four === selected.name)
				return [{ id: c.id, name: c.name, iconUrl: c.iconUrl ?? null, position: '4-piece' }];
			if (b.discSets.two?.includes(selected.name))
				return [{ id: c.id, name: c.name, iconUrl: c.iconUrl ?? null, position: '2-piece' }];
			return [];
		});
	if (selected && kind === 'materials')
		recommended = builds.flatMap((b) => {
			const c = name(b.characterId);
			const m = b.materials.find((x) => x.name === selected.name);
			return m && c
				? [
						{
							id: c.id,
							name: c.name,
							iconUrl: c.iconUrl ?? null,
							position: `×${m.count.toLocaleString('en-US')}`,
						},
					]
				: [];
		});
	if (selected && kind === 'enemies') {
		// Agents you own whose attribute (or its variant: Frost is Ice, Honed Edge is Physical…) hits a weakness.
		const weak = ((selected.detail as { weakness?: string[] }).weakness ?? []).map((w) => w.toLowerCase());
		const mine = new Set(roster.map((x) => x.characterId));
		recommended = chars
			.filter((c) => mine.has(c.id) && weak.includes(baseAttribute(c.attribute)))
			.map((c) => ({
				id: c.id,
				name: c.name,
				iconUrl: c.iconUrl ?? null,
				attribute: c.attribute,
				position: c.rarity,
				note: `${c.attribute} · ${c.role}`,
			}));
	}
	recommended.sort((a, b) => a.position.localeCompare(b.position, undefined, { numeric: true }));
	// Enemies list your agents by rank: S before A (the plain sort above would put A first).
	if (kind === 'enemies') recommended.reverse();
	for (const r of recommended) {
		const attr = name(r.id)?.attribute;
		if (!r.attribute && attr) r.attribute = attr;
	}
	return { kind, items, selected, ownedSelected: !!selected && owned.has(selected.id), recommended };
}

export type { Character };
