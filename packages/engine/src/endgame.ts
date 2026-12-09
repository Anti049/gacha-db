// Endgame picks and the value of adding an agent. Shiyu Defense needs two teams and Deadly Assault three,
// with no agent in two teams; pull priority and the free S-rank pick both ask how much better those get.
import type { EngineInput } from './input';
import { allTeams, type TeamScore, type Weights } from './score';

/**
 * Best set of up to n teams sharing no agent, from the top `limit` teams (depth-first, pruned by an upper
 * bound). A small roster that cannot field n teams still gets its best partial set, so adding an agent
 * always shows up as a gain.
 */
export function bestDisjoint(
	teams: TeamScore[],
	n: number,
	limit = 200,
): { teams: TeamScore[]; total: number } {
	const pool = teams.slice(0, limit);
	let best: TeamScore[] = [];
	let bestTotal = -1;
	const pick: TeamScore[] = [];
	const used = new Set<string>();
	const search = (from: number, sum: number) => {
		if (sum > bestTotal) {
			bestTotal = sum;
			best = [...pick];
		}
		if (pick.length === n) return;
		for (let i = from; i < pool.length; i++) {
			const t = pool[i] as TeamScore;
			// Teams are sorted best first, so this one's total bounds every remaining slot.
			if (sum + t.total * (n - pick.length) <= bestTotal) return;
			if (t.ids.some((id) => used.has(id))) continue;
			for (const id of t.ids) used.add(id);
			pick.push(t);
			search(i + 1, sum + t.total);
			pick.pop();
			for (const id of t.ids) used.delete(id);
		}
	};
	search(0, 0);
	return { teams: best, total: Math.max(0, bestTotal) };
}

export interface EndgameValue {
	shiyu: { teams: TeamScore[]; total: number };
	assault: { teams: TeamScore[]; total: number };
	value: number;
}

/** Best Shiyu pair plus best Deadly Assault trio of teams, from owned agents. */
export function endgameValue(x: EngineInput, w?: Weights): EndgameValue {
	const teams = allTeams(x, 'owned', 0, w);
	const shiyu = bestDisjoint(teams, 2);
	const assault = bestDisjoint(teams, 3);
	return { shiyu, assault, value: shiyu.total + assault.total };
}

/** Value of a Mindscape rank until AI summaries say what each one changes (Phase 9). */
export const MINDSCAPE_GAIN = 2;

export interface Gain {
	id: string;
	gain: number;
	/** New team keys that the agent enables in the endgame picks. */
	newTeams: string[][];
	/** True when the agent is already owned and the gain is a Mindscape's. */
	duplicate: boolean;
}

/** Marginal value of one agent: the gain in the best Shiyu pair plus the best Deadly Assault teams. */
export function marginalValue(id: string, x: EngineInput, before: EndgameValue = endgameValue(x)): Gain {
	const owned = x.owned.get(id);
	if (owned) return { id, gain: owned.rank >= 6 ? 0 : MINDSCAPE_GAIN, newTeams: [], duplicate: true };
	const after = endgameValue({ ...x, owned: new Map(x.owned).set(id, { rank: 0, level: 60 }) });
	const beforeKeys = new Set(
		[...before.shiyu.teams, ...before.assault.teams].map((t) => [...t.ids].sort().join('+')),
	);
	const newTeams = [...after.shiyu.teams, ...after.assault.teams]
		.filter((t) => !beforeKeys.has([...t.ids].sort().join('+')))
		.map((t) => t.ids);
	return { id, gain: after.value - before.value, newTeams, duplicate: false };
}

/** Ranks candidates (upcoming banners, wishlist, a selector pool) by gain, best first. */
export function rankByGain(ids: string[], x: EngineInput): Gain[] {
	const before = endgameValue(x);
	return ids.map((id) => marginalValue(id, x, before)).sort((a, b) => b.gain - a.gain);
}
