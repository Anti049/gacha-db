// Pull odds, computed exactly (no sampling) with dynamic programming over the channel state
// (pulls since the last S rank, and whether the next S rank is guaranteed featured).
import type { PityRules } from '@gp/core';

export interface ChannelState {
	pity: number;
	guaranteed: boolean;
}

/** Chance of an S rank on the pull that brings the pity counter to `count` (1-based). */
export function sRate(rules: PityRules, count: number): number {
	if (count >= rules.hard) return 1;
	if (count < rules.softStart) return rules.baseRate;
	return Math.min(1, rules.baseRate + rules.softStep * (count - rules.softStart + 1));
}

/**
 * Probability mass of the number of pulls needed for one featured S rank: pmf[n] = chance it arrives on
 * exactly pull n (pmf[0] = 0). The longest wait (lose the 50/50 at hard pity, then hard pity again) bounds it.
 */
export function featuredPmf(rules: PityRules, start: ChannelState): number[] {
	const pity = Math.max(0, Math.min(rules.hard - 1, start.pity));
	const maxPulls = rules.hard - pity + (start.guaranteed ? 0 : rules.hard);
	const pmf = new Array<number>(maxPulls + 1).fill(0);
	// mass[g][p]: probability of still waiting at pity p with guarantee flag g.
	let mass = [new Array<number>(rules.hard).fill(0), new Array<number>(rules.hard).fill(0)];
	(mass[start.guaranteed ? 1 : 0] as number[])[pity] = 1;
	for (let n = 1; n <= maxPulls; n++) {
		const next = [new Array<number>(rules.hard).fill(0), new Array<number>(rules.hard).fill(0)];
		for (let g = 0; g < 2; g++)
			for (let p = 0; p < rules.hard; p++) {
				const m = mass[g]?.[p] ?? 0;
				if (!m) continue;
				const s = sRate(rules, p + 1);
				const win = g ? 1 : rules.featuredChance;
				pmf[n] = (pmf[n] ?? 0) + m * s * win; // featured S rank: done
				(next[1] as number[])[0] = (next[1]?.[0] ?? 0) + m * s * (1 - win); // lost the 50/50: next is guaranteed
				if (p + 1 < rules.hard) (next[g] as number[])[p + 1] = (next[g]?.[p + 1] ?? 0) + m * (1 - s); // keep counting
			}
		mass = next;
	}
	return pmf;
}

/** Distribution of the total pulls for two goals in a row (e.g. an agent, then their W-Engine). */
export function convolve(a: number[], b: number[]): number[] {
	const out = new Array<number>(a.length + b.length - 1).fill(0);
	for (let i = 0; i < a.length; i++) {
		const ai = a[i] ?? 0;
		if (ai) for (let j = 0; j < b.length; j++) out[i + j] = (out[i + j] ?? 0) + ai * (b[j] ?? 0);
	}
	return out;
}

/** pmf for `copies` featured copies on one channel: after the first, each copy starts fresh. */
export function copiesPmf(rules: PityRules, start: ChannelState, copies: number): number[] {
	if (copies <= 0) return [1];
	let pmf = featuredPmf(rules, start);
	for (let i = 1; i < copies; i++) pmf = convolve(pmf, featuredPmf(rules, { pity: 0, guaranteed: false }));
	return pmf;
}

/** cdf[n] = chance of success within n pulls. */
export const cdf = (pmf: number[]) => {
	let s = 0;
	return pmf.map((p) => {
		s += p;
		return s;
	});
};
/** Mean pulls to success. */
export const expectedPulls = (pmf: number[]) => pmf.reduce((s, p, n) => s + p * n, 0);
/** The most pulls success can take. */
export const worstCase = (pmf: number[]) => pmf.length - 1;

/** Chance of success within `pulls` (certain at or beyond the worst case). */
export function chanceWithin(pmf: number[], pulls: number): number {
	const c = cdf(pmf);
	return pulls >= c.length - 1 ? 1 : (c[Math.max(0, pulls)] ?? 0);
}

/** Pulls needed to reach a confidence, e.g. 0.5 for the median, 0.9 for "safe". */
export function pullsForChance(pmf: number[], chance: number): number {
	const i = cdf(pmf).findIndex((v) => v >= chance - 1e-12);
	return i === -1 ? pmf.length - 1 : i;
}

/**
 * How many featured copies N pulls give: result[c] = P(exactly c copies), with c capped at maxCopies
 * (so the last bucket means "maxCopies or more"). The UI shows P(at least c).
 */
export function featuredOdds(
	r: PityRules,
	pity: number,
	guaranteed: boolean,
	pulls: number,
	maxCopies = 7,
): number[] {
	// dp[g][p][c] flattened into a map keyed "p|g|c".
	let dp = new Map<string, number>([[`${pity}|${+guaranteed}|0`, 1]]);
	for (let i = 0; i < pulls; i++) {
		const next = new Map<string, number>();
		const put = (k: string, v: number) => v && next.set(k, (next.get(k) ?? 0) + v);
		for (const [key, prob] of dp) {
			const [p, g, c] = key.split('|').map(Number) as [number, number, number];
			const hit = sRate(r, p + 1);
			if (hit < 1) put(`${p + 1}|${g}|${c}`, prob * (1 - hit)); // no S rank
			const win = g ? 1 : r.featuredChance;
			put(`0|0|${Math.min(c + 1, maxCopies)}`, prob * hit * win); // featured
			if (!g) put(`0|1|${c}`, prob * hit * (1 - win)); // lost the 50/50
		}
		dp = next;
	}
	const byCopies = new Array<number>(maxCopies + 1).fill(0);
	for (const [key, prob] of dp) {
		const c = Number(key.split('|')[2]);
		byCopies[c] = (byCopies[c] ?? 0) + prob;
	}
	return byCopies;
}

/** P(at least c copies) from featuredOdds' exact distribution. */
export const atLeast = (byCopies: number[]) =>
	byCopies.map((_, c) => byCopies.slice(c).reduce((s, p) => s + p, 0));
