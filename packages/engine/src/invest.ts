// Comparing investments (Phase 9C, the Team Builder's "Pull advice" and the Ask tool): a new agent, one
// more Mindscape, or a signature W-Engine, ranked by endgame gain per pull spent. A new agent's gain is the
// engine's own marginal value. A Mindscape's or W-Engine's gain per team comes from an approved
// investment value (`values`, keyed "<agent id>:M1"… or ":W") and otherwise from a flat estimate, flagged
// `estimate` so the page can say so.
import { endgameValue, MINDSCAPE_GAIN, marginalValue } from './endgame';
import type { EngineInput } from './input';
import { expectedPulls, featuredPmf } from './odds';

/** Estimated gain of a signature W-Engine on its agent, per endgame team the agent is in. */
export const W_ENGINE_GAIN_PER_TEAM = 3;

export interface InvestmentOption {
	kind: 'agent' | 'mindscape' | 'weapon';
	/** The agent the option is about (for a W-Engine: the agent it is the signature of). */
	id: string;
	label: string;
	/** For a Mindscape: which rank ("M1"…"M6"); looks up the approved value. Defaults to the next rank. */
	rank?: string;
}

/** The key of an approved value: "<agent id>:M2" or "<agent id>:W". */
export const investmentKey = (id: string, investment: string) => `${id}:${investment}`;

export interface Investment extends InvestmentOption {
	gain: number;
	expectedPulls: number;
	/** Endgame teams (in the current picks, or new ones) the option helps. */
	teams: number;
	/** Gain for every 100 pulls it is expected to cost: the ranking key. */
	per100: number;
	estimate: boolean;
}

/**
 * Ranks options by gain per expected pull. Pity is taken from `pity` for the first pull of each channel
 * (the planner's current state) — good enough to compare options, not a plan.
 */
export function compareInvestments(
	options: InvestmentOption[],
	x: EngineInput,
	pity: { agent: { pity: number; guaranteed: boolean }; weapon: { pity: number; guaranteed: boolean } } = {
		agent: { pity: 0, guaranteed: false },
		weapon: { pity: 0, guaranteed: false },
	},
	values: Map<string, number> = new Map(),
): Investment[] {
	const before = endgameValue(x);
	const picks = [...before.shiyu.teams, ...before.assault.teams];
	const inPicks = (id: string) => picks.filter((t) => t.ids.includes(id)).length;
	const agentCost = expectedPulls(featuredPmf(x.pity.character, pity.agent));
	const weaponCost = expectedPulls(featuredPmf(x.pity.weapon, pity.weapon));
	return options
		.map((o): Investment => {
			if (o.kind === 'agent') {
				const g = marginalValue(o.id, x, before);
				const cost = agentCost;
				return {
					...o,
					gain: g.gain,
					expectedPulls: Math.round(cost),
					teams: g.newTeams.length || inPicks(o.id),
					per100: round((g.gain / cost) * 100),
					estimate: g.duplicate,
				};
			}
			const teams = Math.max(1, inPicks(o.id));
			const rank = o.rank ?? `M${(x.owned.get(o.id)?.rank ?? 0) + 1}`;
			const approved = values.get(investmentKey(o.id, o.kind === 'mindscape' ? rank : 'W'));
			const perTeam = approved ?? (o.kind === 'mindscape' ? MINDSCAPE_GAIN : W_ENGINE_GAIN_PER_TEAM);
			const gain = round(perTeam * teams);
			const cost = o.kind === 'mindscape' ? agentCost : weaponCost;
			return {
				...o,
				gain,
				expectedPulls: Math.round(cost),
				teams,
				per100: round((gain / cost) * 100),
				estimate: approved === undefined,
			};
		})
		.sort((a, b) => b.per100 - a.per100 || b.gain - a.gain);
}

const round = (n: number) => Math.round(n * 10) / 10;
