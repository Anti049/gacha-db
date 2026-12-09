// Compare agents and build cards (Phase 9D.3). Everything here reads stored data only: the engine's cached
// teams and build scores, the roster's gear from HoYoLAB, tiers and usage from zzz-build, stats from the wiki.

import { getDb, t } from '@gp/db';
import { type BuildScore, type DiscSwap, discSwaps, type Gear } from '@gp/engine';
import { attributeColor, monogram } from '@gp/ui/data';
import { and, desc, eq } from 'drizzle-orm';
import { readCache } from './cache.ts';

type Team = { ids: string[]; total: number };
type RosterGear = Gear & { stats?: { name: string; value: string }[] };

/** One column of the comparison table. */
export interface CompareColumn {
	id: string;
	name: string;
	mono: string;
	color: string;
	specialty: string;
	tier: string | null;
	usage: number | null; // average share of clears per stage, over teams in the latest usage stats
	stats: string;
	best: { names: string[]; total: number; projected: boolean } | null;
}

/** The data a build card shows (the page previews it in HTML, /compare/card renders it as a PNG). */
export interface BuildCard {
	id: string;
	name: string;
	mono: string;
	color: string;
	line: string; // "M0 · LV 60 · BUILD SCORE 74"
	weapon: string | null;
	discs: string | null;
	stats: string | null;
	owner: string;
	owned: boolean;
}

/** Final stats worth a card line, in the character screen's order. */
const CARD_STATS = [
	'ATK',
	'HP',
	'CRIT Rate',
	'CRIT DMG',
	'PEN Ratio',
	'Anomaly Proficiency',
	'Impact',
	'Energy Regen',
];

export function compareView(profileId: number, game: string, ids: string[]) {
	const db = getDb();
	const chars = db.select().from(t.characters).where(eq(t.characters.game, game)).all();
	const byId = new Map(chars.map((c) => [c.id, c]));
	const owned = new Set(
		db
			.select({ id: t.roster.characterId })
			.from(t.roster)
			.where(and(eq(t.roster.profileId, profileId), eq(t.roster.game, game)))
			.all()
			.map((r) => r.id),
	);
	const tierRows = db.select().from(t.tiers).where(eq(t.tiers.game, game)).orderBy(desc(t.tiers.asOf)).all();
	const usage = db
		.select()
		.from(t.teamUsage)
		.where(eq(t.teamUsage.game, game))
		.orderBy(desc(t.teamUsage.asOf))
		.all();
	const latest = usage.filter((u) => u.asOf === usage[0]?.asOf);
	const stages = [...new Set(latest.map((u) => `${u.mode}:${u.stage}`))];
	const ownedTeams = readCache<Team[]>(profileId, 'teams', 'owned') ?? [];
	const projected = readCache<Team[]>(profileId, 'teams', 'projected') ?? [];
	const name = (id: string) => byId.get(id)?.name ?? id;
	const columns: CompareColumn[] = ids.flatMap((id) => {
		const c = byId.get(id);
		if (!c) return [];
		// Usage: per stage, the summed appearance of the listed teams that include the agent; averaged over stages.
		const usageShare = stages.length
			? stages.reduce(
					(s, key) =>
						s +
						latest
							.filter((u) => `${u.mode}:${u.stage}` === key && u.members.includes(id))
							.reduce((x, u) => x + u.appearance, 0),
					0,
				) / stages.length
			: null;
		const st = (c.kit?.stats ?? {}) as Record<string, string>;
		const stats = ['ATK', 'HP', 'DEF']
			.filter((k) => st[k])
			.map((k) => `${k} ${st[k]}`)
			.join(' · ');
		const own = ownedTeams.find((tm) => tm.ids.includes(id));
		const proj = own ? null : projected.find((tm) => tm.ids.includes(id));
		const best = own ?? proj;
		return [
			{
				id,
				name: c.name,
				mono: monogram(c.name),
				color: attributeColor(c.attributeVariant, c.attribute),
				specialty: `${c.role} · ${c.attributeVariant ?? c.attribute}`,
				tier: tierRows.find((r) => r.characterId === id)?.tier ?? null,
				usage: usageShare === null ? null : Math.round(usageShare * 10) / 10,
				stats: stats || 'Not on the wiki yet',
				best: best ? { names: best.ids.map(name), total: Math.round(best.total), projected: !own } : null,
			},
		];
	});
	return {
		columns,
		owned: [...owned],
		choices: chars
			.filter((c) => !ids.includes(c.id))
			.map((c) => ({ id: c.id, name: c.name }))
			.sort((a, b) => a.name.localeCompare(b.name)),
	};
}

export function buildCard(profileId: number, game: string, id: string): BuildCard | null {
	const db = getDb();
	const c = db
		.select()
		.from(t.characters)
		.where(and(eq(t.characters.game, game), eq(t.characters.id, id)))
		.get();
	if (!c) return null;
	const r = db
		.select()
		.from(t.roster)
		.where(and(eq(t.roster.profileId, profileId), eq(t.roster.game, game), eq(t.roster.characterId, id)))
		.get();
	const profile = db
		.select({ name: t.profiles.name })
		.from(t.profiles)
		.where(eq(t.profiles.id, profileId))
		.get();
	const score = readCache<BuildScore>(profileId, 'builds', id);
	const weapon = r?.weaponId
		? db
				.select({ name: t.weapons.name })
				.from(t.weapons)
				.where(and(eq(t.weapons.game, game), eq(t.weapons.id, r.weaponId)))
				.get()
		: null;
	const gear = (r?.gear ?? null) as RosterGear | null;
	// Disc sets as "Chaotic Metal ×4 · Woodpecker Electro ×2", biggest set first.
	const sets = new Map<string, number>();
	for (const d of gear?.discs ?? []) if (d.setName) sets.set(d.setName, (sets.get(d.setName) ?? 0) + 1);
	const discs = [...sets]
		.sort((a, b) => b[1] - a[1])
		.map(([s, n]) => `${s} ×${n}`)
		.join(' · ');
	const st = new Map((gear?.stats ?? []).map((s) => [s.name, s.value]));
	const stats = CARD_STATS.filter((k) => st.get(k))
		.slice(0, 4)
		.map((k) => `${k.replace(' Rate', '').replace(' Ratio', '')} ${st.get(k)}`)
		.join(' · ');
	return {
		id,
		name: c.name,
		mono: monogram(c.name),
		color: attributeColor(c.attributeVariant, c.attribute),
		line: r
			? [`M${r.rank ?? 0}`, `LV ${r.level ?? '?'}`, score ? `BUILD SCORE ${score.total}` : null]
					.filter(Boolean)
					.join(' · ')
			: 'NOT OWNED',
		weapon: weapon ? `${weapon.name} R${r?.weaponRank ?? 1}` : null,
		discs: discs || null,
		stats: stats || null,
		owner: profile?.name ?? '',
		owned: !!r,
	};
}

/** The disc optimizer's best trades for the agents being compared (each against your whole roster). */
export function discAdvice(
	profileId: number,
	game: string,
	ids: string[],
): (DiscSwap & { fromName: string; toName: string })[] {
	const db = getDb();
	const builds = new Map(
		db
			.select()
			.from(t.builds)
			.where(eq(t.builds.game, game))
			.all()
			.map((b) => [b.characterId, b]),
	);
	const names = new Map(
		db
			.select({ id: t.characters.id, name: t.characters.name })
			.from(t.characters)
			.where(eq(t.characters.game, game))
			.all()
			.map((c) => [c.id, c.name]),
	);
	const wearers = db
		.select()
		.from(t.roster)
		.where(and(eq(t.roster.profileId, profileId), eq(t.roster.game, game)))
		.all()
		.flatMap((r) => {
			const b = builds.get(r.characterId);
			const discs = (r.gear as RosterGear | null)?.discs ?? [];
			return b && discs.length
				? [
						{
							id: r.characterId,
							gear: { discs },
							rec: {
								weapons: b.weapons,
								discSets: b.discSets,
								mainStats: b.mainStats ?? {},
								subPriority: b.subPriority ?? [],
							},
						},
					]
				: [];
		});
	return discSwaps(wearers, 50)
		.filter((s) => ids.includes(s.from))
		.slice(0, 3)
		.map((s) => ({ ...s, fromName: names.get(s.from) ?? s.from, toName: names.get(s.to) ?? s.to }));
}
