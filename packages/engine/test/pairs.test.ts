// Pair synergy from usage (pairs.ts): shares by appearance, the larger direction, thresholds, scoring.
import { describe, expect, test } from 'bun:test';
import { DEFAULT_WEIGHTS, type EngineInput, hasSynergy, pairTable, scoreTeam, triPairs } from '../src/index';

const row = (members: string[], appearance: number) => ({ mode: 'shiyu', stage: '1', members, appearance });
// R(emielle) is always with V(elina); A(ria) mostly with R; X is a rare agent in one tiny team.
const usage = [
	row(['R', 'V', 'A'], 4),
	row(['R', 'V', 'B'], 6),
	row(['V', 'C', 'D'], 10),
	row(['A', 'E', 'F'], 1),
	row(['X', 'R', 'E'], 0.5),
];

describe('pairTable', () => {
	const t = pairTable(usage);
	test('strength is the larger share, of the agent whose partner it is', () => {
		// R's teams: 4+6+0.5 = 10.5, with V in 10 → 0.95; V's: 20, with R in 10 → 0.5.
		expect(t.get('R|V')?.strength).toBeCloseTo(10 / 10.5, 3);
		expect(t.get('R|V')?.of).toBe('R');
		// A: 5 total, 4 with R → 0.8 (R's side is only 4/10.5).
		expect(t.get('A|R')).toMatchObject({ strength: 0.8, of: 'A' });
	});
	test('a rare agent’s one team is not trusted, and weak shares are ignored', () => {
		// X has 0.5% in total: below the minimum, so only R's side (0.5/10.5 < 0.1) could count.
		expect(t.get('R|X')).toBeUndefined();
		expect(t.get('B|V')?.of).toBe('B'); // B (6) is always with V, though only 6/20 of V's usage
	});
});

describe('scoring', () => {
	const C = (id: string, role = 'Anomaly', attribute = id) => ({
		id,
		name: id,
		rarity: 'S' as const,
		role,
		attribute,
		aa: { unparsed: true as const },
		tags: [],
	});
	const x = {
		game: 'zzz',
		characters: ['R', 'V', 'A', 'B', 'C', 'D', 'E', 'F', 'X', 'S'].map((id) =>
			C(id, id === 'S' ? 'Support' : 'Anomaly'),
		),
		owned: new Map(),
		projected: new Set<string>(),
		tiers: new Map(),
		usage,
		guideTeams: [],
		rules: [],
		pity: {} as never,
	} as unknown as EngineInput;

	test('pairs add labelled points, capped per trio', () => {
		const s = scoreTeam(['R', 'V', 'A'], x);
		const pairs = s.parts.filter((p) => p.label.includes('% of'));
		expect(pairs.map((p) => p.label)).toEqual(['V is in 95% of R teams', 'R is in 80% of A teams']);
		expect(pairs.reduce((n, p) => n + p.pts, 0)).toBeLessThanOrEqual(DEFAULT_WEIGHTS.pairCap);
	});
	test('a trio nobody used counts as synergy when its pairs are played together', () => {
		expect(triPairs(['R', 'V', 'S'], usage).map((p) => p.p.of)).toEqual(['R']);
		expect(hasSynergy(['R', 'V', 'S'], x)).toBe(true);
		expect(hasSynergy(['C', 'E', 'S'], x)).toBe(false);
	});
	test('ranking uses the unclamped sum, so teams over 100 keep their order', () => {
		const s = scoreTeam(['R', 'V', 'A'], x);
		expect(s.raw).toBeCloseTo(
			s.parts.reduce((n, p) => n + p.pts, 0),
			5,
		);
	});
});
