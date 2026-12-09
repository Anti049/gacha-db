// The synergy list importer: groups, link names or plain names, the subject skipped, proposals filed once.
import { describe, expect, test } from 'bun:test';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { GROUP_POINTS, parseSynergyList, proposeSynergies } from '../src/synergy-import';

const known = [
	{ id: '1581', name: 'Remielle' },
	{ id: '1561', name: 'Velina' },
	{ id: '1501', name: 'Aria' },
	{ id: '1491', name: 'Promeia' },
	{ id: '1131', name: 'Burnice' },
	{ id: '1261', name: 'Jane', fullName: 'Jane Doe' },
	{ id: '1401', name: 'Alice' },
	{ id: '1191', name: 'Ellen' },
];
const site = 'https://guide.example/zzz/characters';

// Same shape as a guide's synergy section; the wording here is made up.
const markdown = `* [Velina](${site}/velina) - Her best partner by far, for reasons explained at length.
* [Aria](${site}/aria) [Promeia](${site}/promeia) [Burnice](${site}/burnice) - Strong drivers for her teams.
  This group's text wraps onto a second line - with a dash in it.
* [Jane Doe](${site}/jane-doe) - Works, with caveats.
* [Alice](${site}/alice) [Nobody](${site}/nobody) [Remielle](${site}/remielle) - Everyone else.`;

describe('parseSynergyList', () => {
	test('markdown links: one group per bullet, in order; unknown names reported; subject skipped', () => {
		const p = parseSynergyList(markdown, '1581', known);
		expect(p.groups).toEqual([
			{ rank: 0, ids: ['1561'] },
			{ rank: 1, ids: ['1501', '1491', '1131'] },
			{ rank: 2, ids: ['1261'] },
			{ rank: 3, ids: ['1401'] },
		]);
		expect(p.unknown).toEqual(['Nobody']);
		expect(p.hosts).toEqual(['guide.example']);
	});
	test('plain copied text: known names before the dash, full names before short ones', () => {
		const plain = `Velina - Her best partner.\nAria Promeia - Strong drivers.\nwrapped line without names\nJane Doe - Works.\nEllen mentioned later - not in the head? Ellen`;
		const p = parseSynergyList(plain, '1581', known);
		expect(p.groups.map((g) => g.ids)).toEqual([['1561'], ['1501', '1491'], ['1261'], ['1191']]);
	});
	test('no bullets or dashes: each line is a group', () => {
		const p = parseSynergyList('Velina\nAria Promeia\nJane Doe', '1581', known);
		expect(p.groups.map((g) => g.ids)).toEqual([['1561'], ['1501', '1491'], ['1261']]);
	});
	test('an agent in two groups keeps the first', () => {
		const p = parseSynergyList(
			`* [Aria](${site}/a) - x\n* [Aria](${site}/a) [Alice](${site}/b) - y`,
			'1581',
			known,
		);
		expect(p.groups).toEqual([
			{ rank: 0, ids: ['1501'] },
			{ rank: 1, ids: ['1401'] },
		]);
	});
});

test('proposeSynergies files each pair once, with points by group and no guide text', () => {
	const db = openDb(':memory:');
	migrateDb(db);
	for (const c of known)
		db.insert(t.characters)
			.values({
				game: 'zzz',
				id: c.id,
				name: c.name,
				rarity: 'S',
				role: 'Anomaly',
				attribute: 'Ether',
				released: true,
				provenance: { source: 'test', fetchedAt: '', confidence: 'official' },
			} as never)
			.run();
	// An existing (rejected) rule the other way round stays as it is.
	db.insert(t.rules)
		.values({
			game: 'zzz',
			kind: 'synergy',
			a: '1261',
			b: '1581',
			points: 5,
			why: 'x',
			status: 'rejected',
			origin: 'ai',
			provenance: { source: 'ai', fetchedAt: '', confidence: 'estimate' },
		})
		.run();
	const parsed = parseSynergyList(markdown, '1581', known);
	expect(proposeSynergies(db, 'zzz', '1581', parsed, { name: 'guide.example' })).toEqual({
		proposed: 5,
		skipped: 1,
	});
	const mine = db
		.select()
		.from(t.rules)
		.all()
		.filter((r) => r.provenance?.source === 'guide:guide.example');
	const [first, second, , fourth] = GROUP_POINTS as [number, number, number, number];
	expect(mine.map((r) => [r.b, r.points, r.status])).toEqual([
		['1561', first, 'proposed'],
		['1501', second, 'proposed'],
		['1491', second, 'proposed'],
		['1131', second, 'proposed'],
		['1401', fourth, 'proposed'],
	]);
	expect(mine[0]?.why).toBe('Listed as a top partner for Remielle in a synergy guide');
	expect(JSON.stringify(mine)).not.toContain('best partner by far');
	// Again: nothing new.
	expect(proposeSynergies(db, 'zzz', '1581', parsed, { name: 'guide.example' })).toEqual({
		proposed: 0,
		skipped: 6,
	});
});
