// Pair synergy from endgame usage. Which agents players put together says more about synergy than any
// rule written from kit text: Velina is in nearly every Remielle team people actually play. From the
// latest usage snapshot, each pair gets a strength from 0 to 1: the share of one agent's team usage
// (by appearance %) that includes the other, taking whichever direction is larger. So a pair can count
// for a trio that nobody has used yet, as long as its pairs are played together elsewhere.
import type { EngineInput } from './input';

/** An agent needs this much total appearance (summed %) before its shares count: one rare team is noise. */
export const PAIR_MIN_APPEARANCE = 2;
/** Shares below this aren't synergy, just both agents being popular. */
export const PAIR_MIN_STRENGTH = 0.1;

export interface PairStrength {
	/** 0–1: the larger of "share of a's usage with b" and "share of b's usage with a". */
	strength: number;
	/** Whose usage the share is of (the agent for whom the other is the go-to partner). */
	of: string;
}

const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const cache = new WeakMap<EngineInput['usage'], Map<string, PairStrength>>();

/** Every pair's strength in this usage snapshot (cached per usage array). */
export function pairTable(usage: EngineInput['usage']): Map<string, PairStrength> {
	const hit = cache.get(usage);
	if (hit) return hit;
	const total = new Map<string, number>(); // agent → summed appearance of its teams
	const together = new Map<string, number>(); // pair → summed appearance of teams with both
	for (const u of usage) {
		const members = [...new Set(u.members)];
		for (const m of members) total.set(m, (total.get(m) ?? 0) + u.appearance);
		for (let i = 0; i < members.length; i++)
			for (let j = i + 1; j < members.length; j++) {
				const k = key(members[i] as string, members[j] as string);
				together.set(k, (together.get(k) ?? 0) + u.appearance);
			}
	}
	const table = new Map<string, PairStrength>();
	for (const [k, both] of together) {
		const [a, b] = k.split('|') as [string, string];
		// The share from each side, only for agents with enough usage to trust it.
		const share = (x: string) => {
			const t = total.get(x) ?? 0;
			return t >= PAIR_MIN_APPEARANCE ? both / t : 0;
		};
		const [sa, sb] = [share(a), share(b)];
		const best = sa >= sb ? { strength: sa, of: a } : { strength: sb, of: b };
		if (best.strength >= PAIR_MIN_STRENGTH)
			table.set(k, { strength: Math.min(1, best.strength), of: best.of });
	}
	cache.set(usage, table);
	return table;
}

/** The strong pairs inside a trio, strongest first. */
export function triPairs(
	ids: string[],
	usage: EngineInput['usage'],
): { a: string; b: string; p: PairStrength }[] {
	const table = pairTable(usage);
	const out: { a: string; b: string; p: PairStrength }[] = [];
	for (let i = 0; i < ids.length; i++)
		for (let j = i + 1; j < ids.length; j++) {
			const p = table.get(key(ids[i] as string, ids[j] as string));
			if (p) out.push({ a: ids[i] as string, b: ids[j] as string, p });
		}
	return out.sort((x, y) => y.p.strength - x.p.strength);
}
