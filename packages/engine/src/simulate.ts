// Monte Carlo pieces: a seeded random generator, a pull-by-pull simulator (the "try your luck" panel)
// and the plan simulator that plays a whole pull plan against banners and income 10,000 times.
import type { PityRules } from '@gp/core';
import type { Grant } from './income';
import { type ChannelState, sRate } from './odds';

/** Small, fast seeded PRNG (mulberry32) in [0, 1): results are stable between refreshes and in tests. */
export function rng(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export type PullResult = 'featured' | 'off-banner' | 'A' | 'B';
/** A ranks: 9.4% per pull, guaranteed every 10th pull without one (ZZZ's published rates). */
const A_RATE = 0.094;
const A_HARD = 10;

/** Plays individual pulls. */
export function simulatePulls(rules: PityRules, start: ChannelState, pulls: number, random = Math.random) {
	let { pity, guaranteed } = start;
	let aPity = 0;
	const results: PullResult[] = [];
	const featuredAt: number[] = [];
	for (let n = 1; n <= pulls; n++) {
		aPity++;
		if (random() < sRate(rules, pity + 1)) {
			pity = 0;
			if (guaranteed || random() < rules.featuredChance) {
				results.push('featured');
				featuredAt.push(n);
				guaranteed = false;
			} else {
				results.push('off-banner');
				guaranteed = true;
			}
		} else {
			pity++;
			if (aPity >= A_HARD || random() < A_RATE) {
				results.push('A');
				aPity = 0;
			} else results.push('B');
		}
	}
	return { results, featuredAt, end: { pity, guaranteed } };
}

/** One pull plan step: an agent banner, and optionally its W-Engine banner straight after. */
export interface PlanTarget {
	id: string; // agent id
	label: string;
	/** When the banner opens and closes (ISO); pulls can only happen in this window. */
	startAt: string;
	endAt: string;
	copies: number; // featured agent copies wanted (1 = the agent, 2 = M1…)
	weaponCopies: number; // 0 = skip the W-Engine
}
export interface PlanInput {
	targets: PlanTarget[];
	income: Grant[];
	startPulls: number; // currency on hand, in pulls
	agent: { rules: PityRules; state: ChannelState };
	weapon: { rules: PityRules; state: ChannelState };
	runs?: number;
	seed?: number;
}
export interface TargetOutcome {
	id: string;
	label: string;
	/** Chance of getting everything asked for this target. */
	success: number;
	/** Chance of at least the first agent copy. */
	agentSuccess: number;
	medianSpent: number;
	/** Expected pulls left after this target's banner closes. */
	expectedLeft: number;
}

/** Plays the plan `runs` times: income arrives by date, each target pulls until done or out of currency. */
export function simulatePlan(p: PlanInput): TargetOutcome[] {
	const runs = p.runs ?? 10_000;
	const random = rng(p.seed ?? 1);
	const targets = [...p.targets].sort((a, b) => a.startAt.localeCompare(b.startAt));
	const income = [...p.income].sort((a, b) => a.at.localeCompare(b.at));
	const stats = targets.map(() => ({ ok: 0, agent: 0, spent: [] as number[], left: 0 }));

	for (let run = 0; run < runs; run++) {
		let pulls = p.startPulls;
		let incomeIdx = 0;
		const agent = { ...p.agent.state };
		const weapon = { ...p.weapon.state };
		targets.forEach((t, ti) => {
			// Income up to the banner's end can be spent on it.
			while (incomeIdx < income.length && (income[incomeIdx]?.at ?? '') <= t.endAt)
				pulls += income[incomeIdx++]?.pulls ?? 0;
			const before = pulls;
			const pullFor = (rules: PityRules, st: ChannelState, copies: number) => {
				let got = 0;
				while (got < copies && pulls >= 1) {
					pulls--;
					if (random() < sRate(rules, st.pity + 1)) {
						st.pity = 0;
						if (st.guaranteed || random() < rules.featuredChance) {
							got++;
							st.guaranteed = false;
						} else st.guaranteed = true;
					} else st.pity++;
				}
				return got;
			};
			const a = pullFor(p.agent.rules, agent, t.copies);
			const w = a >= t.copies ? pullFor(p.weapon.rules, weapon, t.weaponCopies) : 0;
			const s = stats[ti] as (typeof stats)[number];
			if (a >= 1) s.agent++;
			if (a >= t.copies && w >= t.weaponCopies) s.ok++;
			s.spent.push(before - pulls);
			s.left += pulls;
		});
	}
	return targets.map((t, i) => {
		const s = stats[i] as (typeof stats)[number];
		const spent = s.spent.sort((a, b) => a - b);
		return {
			id: t.id,
			label: t.label,
			success: s.ok / runs,
			agentSuccess: s.agent / runs,
			medianSpent: spent[Math.floor(spent.length / 2)] ?? 0,
			expectedLeft: s.left / runs,
		};
	});
}
