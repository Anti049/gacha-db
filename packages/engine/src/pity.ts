// Current pity and the 50/50 guarantee per channel, from the imported signal history. HoYoLAB's pity
// endpoint gives the count but not the guarantee; the history does: if the newest S rank on a limited
// channel was a standard-pool item, the 50/50 (75/25 for W-Engines) was lost and the next is guaranteed.
import type { ChannelState } from './odds';

/** Standard-pool S-rank agents (Nekomata, Soldier 11, Koleda, Lycaon, Grace, Rina). */
export const STANDARD_S_AGENTS = new Set(['1021', '1041', '1101', '1141', '1181', '1211']);
/** Their standard-pool S-rank W-Engines. */
export const STANDARD_S_WEAPONS = new Set(['14102', '14104', '14110', '14114', '14118', '14121']);

export interface PullRow {
	gachaId: string;
	bannerType: string; // agent | weapon | standard | bangboo
	itemId: string;
	rarity: string; // S | A | B
	time: string;
}

/** Pity and guarantee for each channel kind. Channels with no history start at 0 with no guarantee. */
export function pityFromLog(
	pulls: PullRow[],
): Record<string, ChannelState & { total: number; lastS?: string }> {
	const out: Record<string, ChannelState & { total: number; lastS?: string }> = {};
	// gachaIds grow over time, so sorting by them gives pull order even within one ten-pull.
	const sorted = [...pulls].sort(
		(a, b) => a.gachaId.length - b.gachaId.length || a.gachaId.localeCompare(b.gachaId),
	);
	for (const p of sorted) {
		if (!out[p.bannerType]) out[p.bannerType] = { pity: 0, guaranteed: false, total: 0 };
		const s = out[p.bannerType] as ChannelState & { total: number; lastS?: string };
		s.total++;
		if (p.rarity === 'S') {
			s.pity = 0;
			s.lastS = p.itemId;
			s.guaranteed =
				(p.bannerType === 'agent' && STANDARD_S_AGENTS.has(p.itemId)) ||
				(p.bannerType === 'weapon' && STANDARD_S_WEAPONS.has(p.itemId));
		} else s.pity++;
	}
	return out;
}

export interface PullStats {
	pulls: number; // every pull logged (all channels but Bangboo)
	sRanks: number;
	avgPity: number | null; // pulls per S-rank, counting the S-rank pull itself
	medianPity: number | null;
	recentPity: number | null; // the last five S-ranks' average
	fiftyFifty: { won: number; lost: number; rate: number | null }; // limited agent channel only
	perS: { itemId: string; bannerType: string; pity: number; time: string; won: boolean | null }[];
}

/**
 * Statistics from the imported signal history. A 50/50 counts only on the limited agent channel when the
 * previous S-rank there did not leave a guarantee: a standard-pool agent then is a loss, anything else a win.
 * Guaranteed S-ranks are excluded from the rate. Bangboo pulls are ignored throughout.
 */
export function pullStats(pulls: PullRow[]): PullStats {
	const sorted = [...pulls]
		.filter((p) => p.bannerType !== 'bangboo')
		.sort((a, b) => a.gachaId.length - b.gachaId.length || a.gachaId.localeCompare(b.gachaId));
	const count: Record<string, number> = {};
	const guaranteed: Record<string, boolean> = {};
	const perS: PullStats['perS'] = [];
	for (const p of sorted) {
		count[p.bannerType] = (count[p.bannerType] ?? 0) + 1;
		if (p.rarity !== 'S') continue;
		const standard =
			(p.bannerType === 'agent' && STANDARD_S_AGENTS.has(p.itemId)) ||
			(p.bannerType === 'weapon' && STANDARD_S_WEAPONS.has(p.itemId));
		const was = guaranteed[p.bannerType] ?? false;
		perS.push({
			itemId: p.itemId,
			bannerType: p.bannerType,
			pity: count[p.bannerType] ?? 0,
			time: p.time,
			won: p.bannerType === 'agent' && !was ? !standard : null,
		});
		count[p.bannerType] = 0;
		guaranteed[p.bannerType] = standard;
	}
	const pities = perS.map((s) => s.pity);
	const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
	const mid = [...pities].sort((a, b) => a - b);
	const won = perS.filter((s) => s.won === true).length;
	const lost = perS.filter((s) => s.won === false).length;
	return {
		pulls: sorted.length,
		sRanks: perS.length,
		avgPity: avg(pities),
		medianPity: mid.length ? (mid[Math.floor((mid.length - 1) / 2)] ?? null) : null,
		recentPity: avg(pities.slice(-5)),
		fiftyFifty: { won, lost, rate: won + lost ? Math.round((won * 100) / (won + lost)) : null },
		perS,
	};
}
