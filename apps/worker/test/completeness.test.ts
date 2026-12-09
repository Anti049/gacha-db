// Phase 9D jobs: generic wiki entries, the endgame cycle archive, the income ledger and the optional
// achievements list. Fetchers are stand-ins (fixtures or a Bun-served sidecar); nothing touches the network.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { entryModules, parseWikiEntry } from '@gp/adapter-zzz';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { resetSecretKey } from '@gp/db/secrets';
import { importHoyolab } from '@gp/sidecar';
import { eq } from 'drizzle-orm';
import {
	achievementsJob,
	cyclesJob,
	detailBuff,
	detailEnemies,
	ledgerJob,
	wikiEntriesJob,
} from '../src/completeness';

process.env.APP_SECRET = Buffer.from(new Uint8Array(32).fill(9)).toString('base64');
resetSecretKey();
const fx = (f: string) =>
	readFileSync(join(import.meta.dir, '../../../packages/adapters/zzz/test/fixtures', f), 'utf8');
const prov = { source: 'test', fetchedAt: '2026-12-01T00:00:00Z', confidence: 'official' as const };

function fresh() {
	const db = openDb(':memory:');
	migrateDb(db);
	db.insert(t.profiles).values({ name: 'Me', settings: {} }).run();
	return db;
}

describe('wiki entries', () => {
	test('stores entries with their menu group and skips ones read this week', async () => {
		const db = fresh();
		const record = parseWikiEntry(
			16,
			{ entry_page_id: '831', name: '[Mobile]', icon_url: '' },
			entryModules(fx('wiki-entry-resonium-831.json')),
		);
		let skipped = 0;
		const deps = {
			fetch: async (
				_m: unknown,
				skip: (menuId: number, item: { entry_page_id: string; name: string; icon_url: string }) => boolean,
			) => {
				if (skip(16, { entry_page_id: '831', name: '[Mobile]', icon_url: '' })) {
					skipped++;
					return [];
				}
				return [record];
			},
		};
		expect(await wikiEntriesJob(db, deps)).toEqual({ entries: 1, skipped: 0 });
		const row = db.select().from(t.wikiEntries).get();
		expect(row).toMatchObject({ kind: 'Resonium', grp: 'systems', name: '[Mobile]' });
		expect(row?.fields.find((f) => f.key === 'Related Gear')?.value).toBe('Imperial Decree: Dark Banner');
		await wikiEntriesJob(db, deps);
		expect(skipped).toBe(1);
	});
});

describe('endgame cycles', () => {
	const usage = (mode: string, stage: string, members: string[], appearance: number, asOf: string) => ({
		game: 'zzz',
		mode,
		stage,
		members,
		appearance,
		avgScore: null,
		asOf,
		provenance: prov,
	});

	test('reads enemies and buffs from whatever shape HoYoLAB sends', () => {
		const detail = {
			floors: [
				{
					buffs: [{ title: 'Overheat', text: '<b>Fire</b> DMG +30%' }],
					node_1: { enemies: [{ name: 'A', weak_element_type: 201 }] },
				},
				{ node_2: { monster_info: [{ name: 'B', weakness: ['ELEMENT_TYPE_ICE'] }] } },
			],
		};
		expect(detailEnemies(detail).map((g) => g.map((e) => `${e.name}:${e.weakness.join('/')}`))).toEqual([
			['A:Fire'],
			['B:Ice'],
		]);
		expect(detailBuff(detail)).toBe('Overheat: Fire DMG +30%');
	});

	test('estimates a cycle from the usage date, fills stages and teams, then an official run replaces it', async () => {
		const db = fresh();
		db.insert(t.catalog)
			.values({
				game: 'zzz',
				kind: 'enemy',
				id: '900',
				name: 'Notorious - Kusarikku',
				data: { weakness: ['Fire'], resistance: ['Ice'] },
				provenance: prov,
			})
			.run();
		db.insert(t.teamUsage)
			.values([
				usage('deadly-assault', 'Kusarikku', ['1', '2', '3'], 12.4, '2026-12-06'),
				usage('deadly-assault', 'Kusarikku', ['4', '5', '6'], 9.8, '2026-12-06'),
			])
			.run();
		await cyclesJob(db, new Date('2026-12-08T12:00:00Z'));
		const est = db.select().from(t.endgameCycles).where(eq(t.endgameCycles.mode, 'deadly-assault')).get();
		expect(est).toMatchObject({ cycleId: 'est-2026-12-06', datesFrom: 'estimate', endAt: null });
		expect(est?.stages[0]?.enemies[0]).toMatchObject({ id: '900', weakness: ['Fire'] });
		expect(est?.topTeams.map((x) => x.appearance)).toEqual([12.4, 9.8]);

		// An account syncs the official dates: the overlapping estimate goes, the official cycle takes the stats.
		db.insert(t.endgameRuns)
			.values({
				accountId: 1,
				game: 'zzz',
				mode: 'deadly-assault',
				cycleId: '77',
				startAt: '2026-12-05T04:00:00Z',
				endAt: '2026-12-19T04:00:00Z',
				summary: { totalScore: 40000 },
				detail: null,
				fetchedAt: prov.fetchedAt,
			})
			.run();
		await cyclesJob(db, new Date('2026-12-08T12:00:00Z'));
		const rows = db.select().from(t.endgameCycles).where(eq(t.endgameCycles.mode, 'deadly-assault')).all();
		expect(rows.map((r) => r.cycleId)).toEqual(['77']);
		expect(rows[0]?.topTeams).toHaveLength(2);

		// After it ends, the next run estimates the following cycle and closes this one.
		await cyclesJob(db, new Date('2026-12-20T12:00:00Z'));
		const after = db.select().from(t.endgameCycles).where(eq(t.endgameCycles.mode, 'deadly-assault')).all();
		expect(after.find((r) => r.cycleId === '77')?.closedAt).toBe('2026-12-19T04:00:00Z');
		expect(after.find((r) => r.cycleId !== '77')).toMatchObject({ datesFrom: 'estimate', closedAt: null });
	});
});

describe('ledger', () => {
	let server: ReturnType<typeof Bun.serve>;
	const asked: string[] = [];
	beforeAll(() => {
		server = Bun.serve({
			port: 0,
			async fetch(req) {
				const path = new URL(req.url).pathname;
				const body = (await req.json()) as { month?: string };
				asked.push(`${path}:${body.month ?? ''}`);
				if (path === '/accounts')
					return Response.json([
						{ game: 'nap_global', uid: 1, server: 's', serverName: 'S', nickname: 'P', level: 60 },
					]);
				if (path === '/zzz/diary')
					return Response.json({
						month: body.month ?? '202612',
						polychromeBySource: [
							{ source: 'daily_activity_rewards', amount: 100 },
							{ source: 'event_rewards', amount: body.month === '202611' ? 900 : 300 },
						],
						totals: [{ type: 'PolychromesData', amount: body.month === '202611' ? 1000 : 400 }],
						monthOptions: ['202612', '202611'],
					});
				if (path === '/zzz/diary-detail')
					return Response.json({ month: body.month, total: 3, bySource: { event_rewards: 3 } });
				return Response.json({ error: 'upstream_error' }, { status: 404 });
			},
		});
		process.env.SIDECAR_URL = `http://localhost:${server.port}`;
		process.env.SIDECAR_TOKEN = '';
	});
	afterAll(() => server.stop());

	test('reads every month once and refreshes only the current one', async () => {
		const db = fresh();
		await importHoyolab(db, 1, { ltuid_v2: '1', ltoken_v2: 'x' });
		await ledgerJob(db);
		const rows = db.select().from(t.ledger).all();
		expect(rows.find((r) => r.month === '2026-11' && r.currency === 'polychrome')).toMatchObject({
			total: 1000,
			sources: { daily_activity_rewards: 100, event_rewards: 900 },
		});
		expect(rows.find((r) => r.month === '2026-12' && r.currency === 'tapes')?.total).toBe(3);
		asked.length = 0;
		await ledgerJob(db);
		// November is stored, so the second run asks only for the current month.
		expect(asked.filter((a) => a.startsWith('/zzz/diary:'))).toEqual(['/zzz/diary:']);
	});
});

describe('achievements', () => {
	const deps = {
		members: async () => ['Another Good Deed (Achievement)', 'Category:Exploration Achievements'],
		pages: async (titles: string[]) =>
			titles.map((title) => ({
				title,
				text: '{{Achievement Infobox\n|title = Another Good Deed\n|id = 3003025\n|category = Exploration\n|rank = Bronze\n}}',
			})),
	};
	test('runs only when a profile turned the feature on', async () => {
		const db = fresh();
		expect(await achievementsJob(db, deps)).toEqual({ skipped: 'no profile has achievements turned on' });
		db.update(t.profiles)
			.set({ settings: { achievements: true } })
			.run();
		expect(await achievementsJob(db, deps)).toEqual({ achievements: 1 });
		expect(db.select().from(t.achievements).get()).toMatchObject({ id: '3003025', rank: 'Bronze' });
	});
});
