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
