// Build score: how close an agent's gear is to the recommended build, 0–100, in four named parts so the
// Agent page can say what to change. Recommendations are names only (from zzz-build's build pages).

export interface RecommendedBuild {
	weapons: string[]; // best first
	discSets: { four?: string; two?: string[] };
	mainStats: Record<string, string[]>; // slot "4" | "5" | "6" → acceptable stats, best first
	subPriority: string[]; // best first
}
export interface GearDisc {
	slot: number;
	setName: string | null;
	main: { name: string; value: string }[];
	subs: { name: string; value: string }[];
}
export interface Gear {
	weaponName?: string | null;
	discs: GearDisc[];
}
export interface BuildScore {
	total: number;
	parts: { label: string; pts: number; max: number; hint?: string }[];
}

/** Stat names differ in punctuation between sources ("ATK%" vs "ATK %"): compare loosely. */
const same = (a: string, b: string) =>
	a.toLowerCase().replace(/[^a-z%]/g, '') === b.toLowerCase().replace(/[^a-z%]/g, '');
/** A main stat shown with a % value is the percent version ("ATK" + "30%" means ATK%). */
const statName = (p: { name: string; value: string }) =>
	p.value.trim().endsWith('%') && !p.name.includes('%') && !/rate|dmg|ratio|pen|regen/i.test(p.name)
		? `${p.name}%`
		: p.name;

export function buildScore(gear: Gear, rec: RecommendedBuild): BuildScore {
	const parts: BuildScore['parts'] = [];
	// W-Engine: 30 for the first recommendation, 20 for the second, 10 for any later one.
	const wi = gear.weaponName ? rec.weapons.findIndex((w) => same(w, gear.weaponName ?? '')) : -1;
	parts.push({
		label: 'W-Engine',
		pts: wi === 0 ? 30 : wi === 1 ? 20 : wi > 1 ? 10 : 0,
		max: 30,
		...(wi !== 0 && rec.weapons[0] ? { hint: `Best: ${rec.weapons[0]}` } : {}),
	});
	// Sets: 20 for the 4-piece, 10 for a recommended 2-piece.
	const counts = new Map<string, number>();
	for (const d of gear.discs) if (d.setName) counts.set(d.setName, (counts.get(d.setName) ?? 0) + 1);
	const has = (name: string | undefined, n: number) =>
		!!name && [...counts].some(([s, c]) => same(s, name) && c >= n);
	const four = has(rec.discSets.four, 4);
	const two = (rec.discSets.two ?? []).some((s) => has(s, 2));
	parts.push({
		label: 'Drive Disc sets',
		pts: (four ? 20 : 0) + (two ? 10 : 0),
		max: 30,
		...(!four && rec.discSets.four ? { hint: `4-piece ${rec.discSets.four}` } : {}),
	});
	// Main stats on slots 4–6: 20 split evenly, full marks for any listed stat.
	const slots = Object.keys(rec.mainStats);
	const good = slots.filter((slot) => {
		const disc = gear.discs.find((d) => String(d.slot) === slot);
		const main = disc?.main[0];
		return !!main && (rec.mainStats[slot] ?? []).some((s) => same(s, statName(main)));
	});
	parts.push({
		label: 'Main stats (slots 4–6)',
		pts: slots.length ? Math.round((20 * good.length) / slots.length) : 0,
		max: 20,
	});
	// Sub-stats: share of sub-stat lines that are on the priority list, top 4 weighted more.
	const subs = gear.discs.flatMap((d) => d.subs.map(statName));
	const weight = (s: string) => {
		const i = rec.subPriority.findIndex((p) => same(p, s));
		return i === -1 ? 0 : i < 4 ? 1 : 0.5;
	};
	const subPts = subs.length ? (20 * subs.reduce((s, x) => s + weight(x), 0)) / subs.length : 0;
	parts.push({ label: 'Sub-stats on priority', pts: Math.round(subPts), max: 20 });
	return { total: parts.reduce((s, p) => s + p.pts, 0), parts };
}

/** For a team slot: the best recommended W-Engine you own (by recommendation order), if any. */
export function bestOwnedWeapon(rec: RecommendedBuild, ownedWeaponNames: string[]): string | undefined {
	return rec.weapons.find((w) => ownedWeaponNames.some((o) => same(o, w)));
}

export interface Wearer {
	id: string;
	gear: Gear;
	rec: RecommendedBuild;
}
export interface DiscSwap {
	from: string; // the agent who gains
	to: string; // the agent the disc comes from (gets the first agent's disc back)
	slot: number;
	gain: number; // build score change for `from`
	cost: number; // build score change for `to` (usually negative)
	give: GearDisc;
	take: GearDisc;
}

/**
 * Disc optimizer, limited to what HoYoLAB reports: only discs your agents already wear. For every pair of
 * agents and every slot, trade the two discs and re-score both builds; keep trades where the first agent gains
 * and the pair gains overall. Discs in storage are never considered because no source lists them.
 */
export function discSwaps(wearers: Wearer[], limit = 5): DiscSwap[] {
	const out: DiscSwap[] = [];
	const score = (w: Wearer, discs: GearDisc[]) => buildScore({ ...w.gear, discs }, w.rec).total;
	const base = new Map(wearers.map((w) => [w.id, score(w, w.gear.discs)]));
	for (const a of wearers)
		for (const b of wearers) {
			if (a === b) continue;
			for (const da of a.gear.discs) {
				const db = b.gear.discs.find((d) => d.slot === da.slot);
				if (!db) continue;
				const aNew = score(
					a,
					a.gear.discs.map((d) => (d === da ? db : d)),
				);
				const bNew = score(
					b,
					b.gear.discs.map((d) => (d === db ? da : d)),
				);
				const gain = aNew - (base.get(a.id) ?? 0);
				const cost = bNew - (base.get(b.id) ?? 0);
				if (gain > 0 && gain + cost > 0)
					out.push({ from: a.id, to: b.id, slot: da.slot, gain, cost, give: da, take: db });
			}
		}
	return out.sort((x, y) => y.gain + y.cost - (x.gain + x.cost) || y.gain - x.gain).slice(0, limit);
}
