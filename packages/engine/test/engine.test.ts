// @gp/engine: odds against the mockup figures, Additional Ability parsing on real wiki text, scoring with
// the Velina × Kafka clash, endgame picks, pity from a log, the plan simulator, income, farming,
// calibration and build scores. Plain objects only.
import { describe, expect, test } from 'bun:test';
import {
	aaMet,
	allTeams,
	atLeast,
	bestDisjoint,
	buildScore,
	calibrate,
	chanceWithin,
	compareInvestments,
	convolve,
	DEFAULT_WEIGHTS,
	type EngineCharacter,
	type EngineInput,
	expectedPulls,
	farmingPlan,
	featuredOdds,
	featuredPmf,
	incomeGrants,
	marginalValue,
	parseAA,
	pityFromLog,
	pullsForChance,
	rankByGain,
	rng,
	scoreTeam,
	simulatePlan,
	worstCase,
	ZZZ_RECURRING,
} from '../src/index';

const AGENT = {
	baseRate: 0.006,
	softStart: 74,
	softStep: 0.06,
	hard: 90,
	featuredChance: 0.5,
	guaranteeAfterLoss: true,
};
const WEAPON = {
	baseRate: 0.01,
	softStart: 64,
	softStep: 0.07,
	hard: 80,
	featuredChance: 0.75,
	guaranteeAfterLoss: true,
};

describe('odds', () => {
	const agent = featuredPmf(AGENT, { pity: 34, guaranteed: false });
	const both = convolve(agent, featuredPmf(WEAPON, { pity: 0, guaranteed: false }));
	test('mockup figures from pity 34: ~70 / ~131 expected, 146 / 306 worst', () => {
		expect(Math.round(expectedPulls(agent))).toBe(70);
		expect(Math.round(expectedPulls(both))).toBe(131);
		expect(worstCase(agent)).toBe(146);
		expect(worstCase(both)).toBe(306);
	});
	test('a pmf sums to 1 and the guarantee shortens the worst case to hard pity', () => {
		expect(agent.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
		expect(worstCase(featuredPmf(AGENT, { pity: 0, guaranteed: true }))).toBe(90);
		expect(chanceWithin(agent, 146)).toBe(1);
		expect(pullsForChance(agent, 0.5)).toBeLessThan(pullsForChance(agent, 0.9));
	});
	test('featuredOdds agrees with the pmf for one copy', () => {
		for (const n of [20, 56, 100, 146])
			expect(atLeast(featuredOdds(AGENT, 34, false, n))[1]).toBeCloseTo(chanceWithin(agent, n), 9);
	});
});

describe('Additional Ability', () => {
	test('parses roles, attributes, faction and "or" lists', () => {
		expect(
			parseAA(
				'When another character in your squad is a Stun or Support character, or shares the same Faction: …',
			),
		).toEqual({ roles: ['Stun', 'Support'], sameFaction: true });
		expect(parseAA('When another character in your squad is an Ice character: …')).toEqual({
			attributes: ['Ice'],
		});
		expect(parseAA('When another character in your squad shares the same Attribute: …')).toEqual({
			sameAttribute: true,
		});
		expect(parseAA('Increases ATK by 10%.')).toEqual({ unparsed: true });
	});
	test("Severian's real text from HoYoWiki", async () => {
		const raw = await Bun.file(
			new URL('../../adapters/zzz/test/fixtures/wiki-entry-agent-severian.json', import.meta.url),
		).json();
		const mods = raw.data.page.modules as { components: { component_id: string; data: string }[] }[];
		const talent = JSON.parse(
			mods.flatMap((m) => m.components).find((c) => c.component_id === 'agent_talent')?.data ?? '{}',
		);
		const aa = talent.list
			.flatMap((g: { children?: { title: string; desc: string }[] }) => g.children ?? [])
			.find((c: { title: string }) => /^Additional Ability/.test(c.title));
		const parsed = parseAA(aa.desc.replace(/<[^>]+>/g, ''));
		expect(parsed.unparsed).toBeUndefined();
		expect(parsed.roles ?? []).toContain('Stun');
	});
	test('aaMet needs another member', () => {
		const a = { id: '1', role: 'Attack', attribute: 'Fire', aa: { roles: ['Stun'] } };
		expect(aaMet(a, [a, { id: '2', role: 'Stun', attribute: 'Ice', aa: {} }])).toBe(true);
		expect(aaMet(a, [a, { id: '2', role: 'Support', attribute: 'Ice', aa: {} }])).toBe(false);
	});
});

// A small sample roster (ids match the real game).
const C = (
	id: string,
	name: string,
	role: string,
	attribute: string,
	aa: EngineCharacter['aa'] = { unparsed: true },
	tags: string[] = [],
): EngineCharacter => ({ id, name, rarity: 'S', role, attribute, aa, tags });
const VELINA = C('1561', 'Velina', 'Anomaly', 'Ether', { roles: ['Anomaly'] });
const KAFKA = C('1651', 'Kafka', 'Anomaly', 'Electric', { roles: ['Anomaly'] }, ['needs:disorder']);
const VIVIAN = C('1331', 'Vivian', 'Anomaly', 'Ether', { roles: ['Anomaly'] });
const YUZUHA = C('1411', 'Yuzuha', 'Support', 'Physical', { roles: ['Anomaly'] });
const REMIELLE = C('1581', 'Remielle', 'Anomaly', 'Fire', { roles: ['Anomaly', 'Support'] });
const ROBIN = C('1661', 'Robin', 'Defense', 'Ether', { roles: ['Attack'] });
const SEVERIAN = C('1461', 'Severian', 'Attack', 'Wind', { roles: ['Stun', 'Support'] });

function input(owned: string[], extra: Partial<EngineInput> = {}): EngineInput {
	return {
		game: 'zzz',
		characters: [VELINA, KAFKA, VIVIAN, YUZUHA, REMIELLE, ROBIN, SEVERIAN],
		owned: new Map(owned.map((id) => [id, { rank: 0, level: 60 }])),
		projected: new Set(),
		tiers: new Map([
			['1561', { tier: 'T0', role: 'Anomaly DPS' }],
			['1651', { tier: 'T0', role: 'Anomaly DPS' }],
			['1411', { tier: 'T0', role: 'Support' }],
		]),
		usage: [],
		guideTeams: [],
		rules: [
			{
				kind: 'anti',
				a: '1561',
				b: 'needs:disorder',
				points: -18,
				why: 'Velina turns Disorder into Vortex, which Disorder agents lose',
			},
			{ kind: 'lead', a: '1581', points: 0, why: 'Remielle opens with her EX Special' },
		],
		pity: { character: AGENT, weapon: WEAPON },
		...extra,
	};
}

describe('team score', () => {
	test('Velina × Kafka clash lowers the team and is listed', () => {
		const x = input(['1561', '1651', '1411', '1331']);
		const clash = scoreTeam(['1561', '1651', '1411'], x);
		const fine = scoreTeam(['1561', '1331', '1411'], x);
		expect(clash.clashes).toHaveLength(1);
		expect(clash.parts.some((p) => p.kind === 'anti' && p.pts === -18)).toBe(true);
		expect(clash.total).toBeLessThan(fine.total + 18);
		expect(fine.parts.find((p) => p.label.includes('Vortex'))).toBeUndefined(); // both Ether: no cross-attribute
	});
	test('a used triple-Anomaly team beats the same pair with a support nobody uses', () => {
		// Remielle/Velina/Aria (used) against Remielle/Velina/Astra Yao (unused): the second Anomaly is the
		// enabler in Disorder/Vortex teams, so the trio doesn't lose the coverage points.
		const ARIA = C('1501', 'Aria', 'Anomaly', 'Ether', { roles: ['Stun', 'Support'], sameFaction: true });
		const ASTRA = C('1311', 'Astra Yao', 'Support', 'Ether', { roles: ['Attack', 'Anomaly'] });
		const base = input(['1581', '1561']);
		const x = {
			...base,
			characters: [...base.characters, ARIA, ASTRA],
			usage: [{ mode: 'deadly-assault', stage: 'boss', members: ['1501', '1561', '1581'], appearance: 3.7 }],
		};
		const trio = scoreTeam(['1581', '1561', '1501'], x);
		expect(trio.parts.map((p) => p.label)).toContain('Anomaly partners enable each other');
		expect(trio.total).toBeGreaterThan(scoreTeam(['1581', '1561', '1311'], x).total);
		// Ether + Electric Anomaly partners count; two Ether ones (no Disorder between them) with an Attack don't.
		const labels = (ids: string[]) => scoreTeam(ids, x).parts.map((p) => p.label);
		expect(labels(['1561', '1331', '1651'])).toContain('Anomaly partners enable each other');
		expect(labels(['1561', '1331', '1461'])).not.toContain('Anomaly partners enable each other');
		expect(labels(['1561', '1331', '1461'])).not.toContain('Stun or support coverage');
	});

	test('parts add up to the total and Remielle leads', () => {
		const s = scoreTeam(['1411', '1561', '1581'], input(['1411', '1561', '1581']));
		expect(s.ids[0]).toBe('1581');
		expect(s.lead?.why).toContain('EX Special');
		expect(Math.round(s.parts.reduce((a, p) => a + p.pts, 0))).toBe(s.total);
	});
	test('meta usage and guides add points', () => {
		const x = input(['1461', '1661', '1411'], {
			usage: [{ mode: 'shiyu', stage: '5-1', members: ['1411', '1461', '1661'], appearance: 4 }],
		});
		expect(
			scoreTeam(['1461', '1661', '1411'], x).parts.find((p) => p.label.startsWith('Endgame usage'))?.pts,
		).toBe(8);
	});
	test('allTeams keeps only synergistic trios, best first, and marks projected ones', () => {
		const x = input(['1561', '1331', '1411', '1661'], { projected: new Set(['1651']) });
		const owned = allTeams(x, 'owned');
		expect(owned.length).toBeGreaterThan(0);
		expect(owned.every((t, i) => i === 0 || (owned[i - 1]?.total ?? 0) >= t.total)).toBe(true);
		expect(allTeams(x, 'projected').some((t) => t.projected)).toBe(true);
	});
});

describe('endgame and priority', () => {
	test('bestDisjoint never reuses an agent', () => {
		const x = input(['1561', '1331', '1411', '1661', '1461', '1581']);
		const pick = bestDisjoint(allTeams(x, 'owned'), 2);
		const ids = pick.teams.flatMap((t) => t.ids);
		expect(new Set(ids).size).toBe(ids.length);
	});
	test('a missing role is worth more than a duplicate', () => {
		const x = input(['1561', '1331', '1581', '1651']); // four Anomaly agents, no support
		const ranked = rankByGain(['1411', '1561'], x);
		expect(ranked[0]?.id).toBe('1411');
		expect(marginalValue('1561', x).duplicate).toBe(true);
	});
});

test('pity and guarantee from a log: an off-banner S means the next is guaranteed', () => {
	const pulls = [
		{ gachaId: '100', bannerType: 'agent', itemId: '1041', rarity: 'S', time: '' }, // Soldier 11: standard
		{ gachaId: '101', bannerType: 'agent', itemId: '1', rarity: 'B', time: '' },
		{ gachaId: '102', bannerType: 'agent', itemId: '1', rarity: 'A', time: '' },
		{ gachaId: '200', bannerType: 'weapon', itemId: '14166', rarity: 'S', time: '' },
	];
	expect(pityFromLog(pulls).agent).toMatchObject({ pity: 2, guaranteed: true });
	expect(pityFromLog(pulls).weapon).toMatchObject({ pity: 0, guaranteed: false });
});

describe('plan simulator and income', () => {
	const target = {
		id: '1601',
		label: 'Sunbringer',
		startAt: '2026-12-02T00:00:00Z',
		endAt: '2027-01-12T20:00:00Z',
		copies: 1,
		weaponCopies: 0,
	};
	const base = {
		agent: { rules: AGENT, state: { pity: 34, guaranteed: false } },
		weapon: { rules: WEAPON, state: { pity: 0, guaranteed: false } },
		income: [],
		runs: 4000,
	};
	test('seeded: same answer twice; enough pulls is certain; none is impossible', () => {
		const a = simulatePlan({ ...base, targets: [target], startPulls: 86 });
		expect(simulatePlan({ ...base, targets: [target], startPulls: 86 })).toEqual(a);
		expect(a[0]?.success).toBeGreaterThan(0.55);
		expect(a[0]?.success).toBeLessThan(0.8);
		expect(simulatePlan({ ...base, targets: [target], startPulls: 146 })[0]?.success).toBe(1);
		expect(simulatePlan({ ...base, targets: [target], startPulls: 0 })[0]?.success).toBe(0);
	});
	test('income counts toward a banner only up to its end', () => {
		const late = [{ at: '2027-02-01T00:00:00Z', pulls: 200, label: 'late', confidence: 'estimate' }];
		expect(simulatePlan({ ...base, targets: [target], startPulls: 0, income: late })[0]?.success).toBe(0);
	});
	test('grants: events on their end date, daily sources each day, disabled sources skipped', () => {
		const g = incomeGrants({
			from: new Date('2026-12-08T00:00:00Z'),
			to: new Date('2026-12-15T00:00:00Z'),
			recurring: ZZZ_RECURRING,
			enabled: new Set(['daily']),
			events: [
				{ name: 'All-New Program', endAt: '2026-12-10T00:00:00Z', amount: 1600, confidence: 'official' },
			],
		});
		expect(g.filter((x) => x.label === 'Daily Engagement')).toHaveLength(7);
		expect(g.find((x) => x.label === 'All-New Program')?.pulls).toBe(10);
		expect(g.some((x) => x.label === 'Inter-Knot Membership')).toBe(false);
	});
	test('rng is deterministic per seed', () => {
		const a = rng(42);
		const b = rng(42);
		expect([a(), a(), a()]).toEqual([b(), b(), b()]);
	});
});

test('farming groups by activity and subtracts inventory', () => {
	const plan = farmingPlan(
		[
			[
				{ name: 'Advanced Ether Chip', count: 30 },
				{ name: 'Denny', count: 100000 },
			],
			[
				{ name: 'Advanced Ether Chip', count: 10 },
				{ name: 'Basic Ether Chip', count: 8 },
			],
		],
		new Map([['Advanced Ether Chip', 16]]),
		new Map([
			[
				'Advanced Ether Chip',
				{
					name: 'Advanced Ether Chip',
					activity: 'Combat Simulation: Ether',
					batteryPerRun: 20,
					dropsPerRun: 2,
				},
			],
			[
				'Basic Ether Chip',
				{ name: 'Basic Ether Chip', activity: 'Combat Simulation: Ether', batteryPerRun: 20, dropsPerRun: 4 },
			],
		]),
	);
	expect(plan.activities[0]).toMatchObject({ activity: 'Combat Simulation: Ether', runs: 12, battery: 240 });
	expect(plan.unplanned).toEqual([{ name: 'Denny', need: 100000 }]);
	expect(plan.days).toBe(1);
});

test('calibration stays within ±50% of the defaults', () => {
	const x = input(['1561', '1331', '1411', '1661', '1461', '1581']);
	const teams = allTeams(x, 'owned').slice(0, 6);
	const w = calibrate(
		teams.map((t) => ({ ids: t.ids, score: 100 })),
		x,
	);
	for (const k of Object.keys(DEFAULT_WEIGHTS) as (keyof typeof DEFAULT_WEIGHTS)[]) {
		const d = DEFAULT_WEIGHTS[k];
		expect(w[k]).toBeGreaterThanOrEqual(Math.min(d * 0.5, d * 1.5) - 1e-9);
		expect(w[k]).toBeLessThanOrEqual(Math.max(d * 0.5, d * 1.5) + 1e-9);
	}
	expect(calibrate([], x)).toEqual(DEFAULT_WEIGHTS);
});

test('build score explains what to change', () => {
	const rec = {
		weapons: ['Incarcerating Grip', 'Steel Cushion'],
		discSets: { four: "Dawn's Bloom", two: ['Woodpecker Electro'] },
		mainStats: { '4': ['CRIT Rate', 'CRIT DMG'], '5': ['Wind DMG%'], '6': ['ATK%'] },
		subPriority: ['CRIT Rate', 'CRIT DMG', 'ATK%', 'PEN', 'ATK'],
	};
	const disc = (slot: number, set: string, main: string, value: string) => ({
		slot,
		setName: set,
		main: [{ name: main, value }],
		subs: [
			{ name: 'CRIT Rate', value: '4.8%' },
			{ name: 'HP', value: '112' },
		],
	});
	const gear = {
		weaponName: 'Steel Cushion',
		discs: [
			disc(1, "Dawn's Bloom", 'HP', '2200'),
			disc(2, "Dawn's Bloom", 'ATK', '316'),
			disc(3, "Dawn's Bloom", 'DEF', '184'),
			disc(4, "Dawn's Bloom", 'CRIT Rate', '24%'),
			disc(5, 'Woodpecker Electro', 'Wind DMG Bonus', '30%'),
			disc(6, 'Woodpecker Electro', 'ATK', '30%'),
		],
	};
	const s = buildScore(gear, rec);
	expect(s.parts.map((p) => p.pts)).toEqual([20, 30, 13, 10]);
	expect(s.parts[0]?.hint).toBe('Best: Incarcerating Grip');
});

test('compareInvestments ranks options by gain per pull and flags estimates', () => {
	const x = input(['1561', '1331', '1411', '1661'], { projected: new Set(['1651']) });
	const r = compareInvestments(
		[
			{ kind: 'agent', id: '1651', label: 'New agent' },
			{ kind: 'mindscape', id: '1561', label: 'M1' },
			{ kind: 'weapon', id: '1561', label: 'Signature W-Engine' },
		],
		x,
	);
	expect(r).toHaveLength(3);
	// Sorted by per100, highest first; each cost is the expected pulls of its channel.
	for (let i = 1; i < r.length; i++) expect((r[i - 1]?.per100 ?? 0) >= (r[i]?.per100 ?? 0)).toBe(true);
	const agent = r.find((o) => o.kind === 'agent');
	expect(agent?.estimate).toBe(false);
	expect(agent?.expectedPulls).toBeGreaterThan(50);
	expect(r.find((o) => o.kind === 'weapon')?.estimate).toBe(true);
	expect(r.find((o) => o.kind === 'weapon')?.expectedPulls).toBeLessThan(agent?.expectedPulls ?? 0);
});

test('compareInvestments uses an approved value instead of the estimate', () => {
	const x = input(['1561', '1331', '1411', '1661']);
	const opt = [{ kind: 'weapon' as const, id: '1561', label: 'W' }];
	const est = compareInvestments(opt, x)[0];
	const approved = compareInvestments(opt, x, undefined, new Map([['1561:W', 7]]))[0];
	expect(est?.estimate).toBe(true);
	expect(approved?.estimate).toBe(false);
	expect(approved?.gain).toBe(7 * (approved?.teams ?? 0));
});
