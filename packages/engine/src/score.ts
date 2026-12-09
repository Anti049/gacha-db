// Team scoring. Every point is an itemised, labelled part, so the UI can show why a team scores what it
// does. Weights are the starting values; calibrate.ts fits them to your own endgame results.
import { aaMet } from './aa';
import { type EngineCharacter, type EngineInput, type Rule, teamKey } from './input';
import { triPairs } from './pairs';

export type PartKind = 'base' | 'synergy' | 'anti' | 'meta';
export interface ScorePart {
	label: string;
	pts: number;
	kind: PartKind;
}
export interface TeamScore {
	/** Members in suggested slot order: index 0 leads. */
	ids: string[];
	total: number;
	/** The parts' plain sum, before rounding and the 0–100 clamp: ranks teams that both show 100. */
	raw: number;
	parts: ScorePart[];
	clashes: Rule[];
	/** The lead rule that put ids[0] first, shown under the LEAD marker. */
	lead?: { id: string; why: string };
	/** Members whose Additional Ability this team activates. */
	aaActive: string[];
	/** True when the team needs an agent you do not own yet (projected pool). */
	projected: boolean;
}

/** Score weights. calibrate.ts adjusts these within ±50%. */
export interface Weights {
	tier: number;
	dps: number;
	enabler: number;
	twoAttack: number;
	crossAnomaly: number;
	aa: number;
	metaPerPercent: number;
	metaCap: number;
	guide: number;
	/** Points for a pair always played together (strength 1), and the most pairs can add to one trio. */
	pair: number;
	pairCap: number;
}
/**
 * Tier weight is 3 per tier point, not the guide's original 5: at 5 an all-T0 trio already saturates the
 * 0–100 scale before synergy counts, and strong teams stop being distinguishable.
 */
export const DEFAULT_WEIGHTS: Weights = {
	tier: 3,
	dps: 15,
	enabler: 10,
	twoAttack: -8,
	crossAnomaly: 5,
	aa: 4,
	metaPerPercent: 2,
	metaCap: 15,
	guide: 6,
	pair: 6,
	pairCap: 10,
};

const TIER_POINTS: Record<string, number> = { T0: 4, 'T0.5': 3.5, T1: 3, 'T1.5': 2.5, T2: 2, T3: 1 };
export const tierValue = (tier: string | undefined) => (tier ? (TIER_POINTS[tier] ?? 1) : 1);

/** Specialties that deal the team's main damage. */
export const DPS_ROLES = ['Attack', 'Anomaly', 'Rupture'];
/** Specialties that enable the damage dealer. Armorer (3.4) buffs and shields like Support/Defense. */
export const ENABLER_ROLES = ['Stun', 'Support', 'Defense', 'Armorer'];
/** Velina turns Disorder into Vortex. */
export const VELINA = '1561';

/** True when a rule applies to these members. Pair: both present. Tag/role: another member has it. */
export function ruleApplies(r: Rule, members: EngineCharacter[]): boolean {
	const a = members.find((m) => m.id === r.a);
	if (!a) return false;
	if (!r.b) return true;
	const others = members.filter((m) => m.id !== r.a);
	if (r.b.startsWith('role:')) return others.some((m) => m.role === r.b?.slice(5));
	if (r.b.includes(':')) return others.some((m) => m.tags.includes(r.b as string));
	return others.some((m) => m.id === r.b);
}

/** Best appearance % of this exact trio across modes and stages; 0 when unused. */
export function usageFor(ids: string[], usage: EngineInput['usage']): number {
	const key = teamKey(ids);
	return usage.reduce((best, u) => (teamKey(u.members) === key ? Math.max(best, u.appearance) : best), 0);
}
export const inGuide = (ids: string[], guide: string[][]) => guide.some((g) => teamKey(g) === teamKey(ids));

/** Slot order: an approved lead rule wins; else Support/Defense/Armorer, then Stun, then damage, ties by tier. */
export function orderTeam(
	ids: string[],
	x: EngineInput,
): { ids: string[]; lead?: { id: string; why: string } } {
	const members = ids.map((id) => character(x, id));
	const leadRule = x.rules.find((r) => r.kind === 'lead' && ids.includes(r.a) && ruleApplies(r, members));
	const rank = (c: EngineCharacter) =>
		c.id === leadRule?.a
			? 0
			: ['Support', 'Defense', 'Armorer'].includes(c.role)
				? 1
				: c.role === 'Stun'
					? 2
					: 3;
	const sorted = [...members].sort(
		(a, b) => rank(a) - rank(b) || tierValue(x.tiers.get(b.id)?.tier) - tierValue(x.tiers.get(a.id)?.tier),
	);
	return {
		ids: sorted.map((c) => c.id),
		...(leadRule ? { lead: { id: leadRule.a, why: leadRule.why } } : {}),
	};
}

const byId = new WeakMap<EngineInput, Map<string, EngineCharacter>>();
/** Character lookup, cached per input. Unknown ids get a placeholder so a bad id never crashes scoring. */
export function character(x: EngineInput, id: string): EngineCharacter {
	let m = byId.get(x);
	if (!m) {
		m = new Map(x.characters.map((c) => [c.id, c]));
		byId.set(x, m);
	}
	return (
		m.get(id) ?? { id, name: id, rarity: 'A', role: '?', attribute: '?', aa: { unparsed: true }, tags: [] }
	);
}

/** Scores one trio and explains it. Pure: same input, same output. */
export function scoreTeam(ids: string[], x: EngineInput, w: Weights = DEFAULT_WEIGHTS): TeamScore {
	const m = ids.map((id) => character(x, id));
	const parts: ScorePart[] = [];
	const add = (label: string, pts: number, kind: PartKind = 'base') => {
		if (pts) parts.push({ label, pts: Math.round(pts * 10) / 10, kind });
	};

	for (const c of m) {
		const tier = x.tiers.get(c.id)?.tier;
		add(`${c.name} ${tier ?? 'unranked'}`, w.tier * tierValue(tier));
	}
	if (m.some((c) => DPS_ROLES.includes(c.role))) add('Has a damage dealer', w.dps);
	// Anomaly agents of different attributes set each other up (Disorder, or Vortex with Velina), so in
	// those teams the second Anomaly does the enabling a Stun or Support agent does elsewhere. Without
	// this, triple-Anomaly teams the meta uses lost 10 points to teams with a support nobody plays.
	const anomaly = m.filter((c) => c.role === 'Anomaly');
	const crossAnomaly = anomaly.length >= 2 && new Set(anomaly.map((c) => c.attribute)).size > 1;
	if (m.some((c) => ENABLER_ROLES.includes(c.role))) add('Stun or support coverage', w.enabler);
	else if (crossAnomaly) add('Anomaly partners enable each other', w.enabler);
	if (m.filter((c) => c.role === 'Attack').length >= 2)
		add('Two Attack DPS compete for field time', w.twoAttack, 'anti');
	if (crossAnomaly)
		add(
			ids.includes(VELINA) ? 'Cross-attribute anomalies (Vortex)' : 'Cross-attribute anomalies (Disorder)',
			w.crossAnomaly,
			'synergy',
		);
	const aaActive = m.filter((c) => aaMet(c, m)).map((c) => c.id);
	for (const id of aaActive) add(`${character(x, id).name} Additional Ability`, w.aa, 'synergy');

	const clashes: Rule[] = [];
	for (const r of x.rules)
		if (r.kind !== 'lead' && ruleApplies(r, m)) {
			add(r.why, r.points, r.points < 0 ? 'anti' : 'synergy');
			if (r.points < 0) clashes.push(r);
		}

	// Pairs players put together across all endgame teams (pairs.ts): synergy guides and kits miss, usage shows.
	let pairPts = 0;
	for (const { a, b, p } of triPairs(ids, x.usage)) {
		const pts = Math.min(w.pair * p.strength, w.pairCap - pairPts);
		if (pts <= 0) break;
		pairPts += pts;
		const [of, other] = p.of === a ? [a, b] : [b, a];
		add(
			`${character(x, other).name} is in ${Math.round(p.strength * 100)}% of ${character(x, of).name} teams`,
			pts,
			'meta',
		);
	}

	const usage = usageFor(ids, x.usage);
	if (usage) add(`Endgame usage ${usage.toFixed(1)}%`, Math.min(w.metaCap, usage * w.metaPerPercent), 'meta');
	else if (inGuide(ids, x.guideTeams)) add('Guide best team', w.guide, 'meta');

	const raw = parts.reduce((s, p) => s + p.pts, 0);
	const total = Math.max(0, Math.min(100, Math.round(raw)));
	const order = orderTeam(ids, x);
	return {
		ids: order.ids,
		total,
		raw,
		parts,
		clashes,
		...(order.lead ? { lead: order.lead } : {}),
		aaActive,
		projected: ids.some((id) => !x.owned.has(id)),
	};
}

/**
 * Real synergy: a damage dealer AND (two Additional Abilities met, OR the trio appears in usage or guides,
 * OR its pairs are played together often enough elsewhere: strengths adding up to at least 0.5).
 */
export function hasSynergy(ids: string[], x: EngineInput): boolean {
	const m = ids.map((id) => character(x, id));
	if (!m.some((c) => DPS_ROLES.includes(c.role))) return false;
	return (
		m.filter((c) => aaMet(c, m)).length >= 2 ||
		usageFor(ids, x.usage) > 0 ||
		inGuide(ids, x.guideTeams) ||
		triPairs(ids, x.usage).reduce((s, t) => s + t.p.strength, 0) >= 0.5
	);
}

/** Every synergistic trio from the pool, best first. Forty agents give 9,880 trios: milliseconds. */
export function allTeams(
	x: EngineInput,
	pool: 'owned' | 'projected',
	minScore = 0,
	w: Weights = DEFAULT_WEIGHTS,
): TeamScore[] {
	const ids = [...new Set([...x.owned.keys(), ...(pool === 'projected' ? x.projected : [])])].filter((id) =>
		x.characters.some((c) => c.id === id),
	);
	const out: TeamScore[] = [];
	for (let i = 0; i < ids.length; i++)
		for (let j = i + 1; j < ids.length; j++)
			for (let k = j + 1; k < ids.length; k++) {
				const trio = [ids[i], ids[j], ids[k]] as string[];
				if (!hasSynergy(trio, x)) continue;
				const s = scoreTeam(trio, x, w);
				if (s.total >= minScore) out.push(s);
			}
	return out.sort((a, b) => b.raw - a.raw || teamKey(a.ids).localeCompare(teamKey(b.ids)));
}
