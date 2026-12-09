// Disc optimizer tests.
import { expect, test } from 'bun:test';

// The optimizer only trades discs agents already wear, and only when the pair comes out ahead.
import { discSwaps } from '../src/build';

test('discSwaps trades a slot-5 disc when both builds are better off overall', () => {
	const d = (slot: number, main: string, set = 'Woodpecker Electro') => ({
		slot,
		setName: set,
		main: [{ name: main, value: '30%' }],
		subs: [],
	});
	const recA = { weapons: [], discSets: {}, mainStats: { '5': ['Ether DMG Bonus'] }, subPriority: [] };
	const recB = { weapons: [], discSets: {}, mainStats: { '5': ['HP%'] }, subPriority: [] };
	const swaps = discSwaps([
		{ id: 'a', gear: { discs: [d(5, 'HP')] }, rec: recA },
		{ id: 'b', gear: { discs: [d(5, 'Ether DMG Bonus')] }, rec: recB },
	]);
	expect(swaps[0]).toMatchObject({ from: 'a', to: 'b', slot: 5 });
	expect(swaps[0]?.gain).toBeGreaterThan(0);
	expect(swaps[0]?.cost).toBeGreaterThan(0);
});

// Pull statistics: pity counts the S-rank pull itself; a guaranteed S-rank does not count toward the 50/50.
import { pullStats } from '../src/pity';

test('pullStats: pity per S-rank and the 50/50 rate', () => {
	let id = 1000;
	const pull = (rarity: string, itemId = 'x') => ({
		gachaId: String(id++),
		bannerType: 'agent',
		itemId,
		rarity,
		time: '',
	});
	const log = [
		...Array.from({ length: 69 }, () => pull('A')),
		pull('S', '1021'), // standard agent at pity 70: a lost 50/50
		...Array.from({ length: 9 }, () => pull('B')),
		pull('S', '1191'), // guaranteed at pity 10: not counted
		...Array.from({ length: 79 }, () => pull('B')),
		pull('S', '1601'), // won at pity 80
	];
	const s = pullStats(log);
	expect(s.sRanks).toBe(3);
	expect(s.perS.map((x) => x.pity)).toEqual([70, 10, 80]);
	expect(s.fiftyFifty).toEqual({ won: 1, lost: 1, rate: 50 });
	expect(s.avgPity).toBe(53);
	expect(s.pulls).toBe(160);
});
