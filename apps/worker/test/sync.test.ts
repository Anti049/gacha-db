// Merge precedence, idempotent re-syncs, code ageing and banner start filling, with a fake adapter
// (no network) on an in-memory database.
import { describe, expect, test } from 'bun:test';
import type { GameAdapter, Source } from '@gp/core';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import type { Rec } from '../src/kinds';
import { mergeByPrecedence } from '../src/merge';
import { syncGame } from '../src/sync';

// A fixed fetch time keeps the fake sources' raw bodies identical between runs, like an unchanged upstream.
const prov = (source: string) => ({ source, fetchedAt: '2026-12-08T12:00:00.000Z', confidence: 'official' });
const precedence = {
	name: ['hoyowiki', 'enka-store'],
	faction: ['hoyowiki'],
	role: ['enka-store', 'hoyowiki'],
};

describe('mergeByPrecedence', () => {
	const enka: Rec = {
		game: 'zzz',
		id: '1',
		name: 'Severian',
		rarity: 'S',
		role: 'Attack',
		attribute: 'Wind',
		released: true,
		provenance: prov('enka-store'),
	};
	const wiki: Rec = {
		game: 'zzz',
		id: '1',
		name: 'Severian Lowell',
		faction: 'Wind Riders',
		role: 'Stun',
		provenance: prov('hoyowiki'),
	};

	test('each field goes to its highest-ranked source, whatever the order', () => {
		for (const order of [
			[enka, wiki],
			[wiki, enka],
		]) {
			const { changed } = mergeByPrecedence('characters', new Map(), order, precedence);
			const r = changed.get('1');
			expect(r).toMatchObject({
				name: 'Severian Lowell',
				faction: 'Wind Riders',
				role: 'Attack',
				attribute: 'Wind',
			});
			expect(r?.provenance.fieldSources).toMatchObject({
				name: 'hoyowiki',
				role: 'enka-store',
				faction: 'hoyowiki',
			});
		}
	});

	test('a lower-ranked source fills gaps but cannot overwrite', () => {
		const first = mergeByPrecedence('characters', new Map(), [enka, wiki], precedence).changed;
		const later: Rec = {
			game: 'zzz',
			id: '1',
			name: 'Sev',
			faction: 'Other',
			provenance: prov('enka-store'),
		};
		const { changed } = mergeByPrecedence('characters', first, [later], precedence);
		// The faction is hoyowiki's; enka ranks below it. Name too. So nothing changes.
		expect(changed.size).toBe(0);
	});

	test('a patch that never becomes a full row is reported', () => {
		const { changed, incomplete } = mergeByPrecedence('characters', new Map(), [wiki], precedence);
		expect(changed.size).toBe(0);
		expect(incomplete[0]).toContain('missing');
	});
});

/** A source that returns fixed records. */
const fixed = <T>(id: string, records: unknown[]): Source<T> => ({
	id,
	cadence: '* * * * *',
	run: async () => ({ records: records as never, raw: [{ key: 'all', body: JSON.stringify(records) }] }),
});

function fakeAdapter(codes: string[]): GameAdapter {
	const empty = {
		characters: [],
		weapons: [],
		versions: [],
		banners: [],
		announcements: [],
		events: [],
		tiers: [],
		usage: [],
		builds: [],
		codes: [],
		catalog: [],
	};
	return {
		game: 'zzz',
		labels: { character: 'Agent', weapon: 'W-Engine', rank: 'M', currency: 'P', ticket: 'T' },
		pity: {
			character: {
				baseRate: 0,
				softStart: 0,
				softStep: 0,
				hard: 90,
				featuredChance: 0.5,
				guaranteeAfterLoss: true,
			},
			weapon: {
				baseRate: 0,
				softStart: 0,
				softStep: 0,
				hard: 80,
				featuredChance: 0.75,
				guaranteeAfterLoss: true,
			},
		},
		precedence,
		sources: {
			...empty,
			characters: [
				fixed('enka-store', [
					{
						game: 'zzz',
						id: '1',
						name: 'A',
						rarity: 'S',
						role: 'Attack',
						attribute: 'Fire',
						released: true,
						provenance: prov('enka-store'),
					},
				]),
			],
			versions: [
				fixed('hoyolab-news', [
					{
						game: 'zzz',
						version: '3.4',
						updateAt: '2026-12-01T22:00:00.000Z',
						provenance: prov('hoyolab-news'),
					},
				]),
			],
			banners: [
				fixed('hoyolab-news', [
					{
						game: 'zzz',
						id: '3.4:X',
						channelName: 'X',
						kind: 'character',
						featuredIds: ['1'],
						startAt: null,
						endAt: '2027-01-12T19:59:00.000Z',
						version: '3.4',
						provenance: prov('hoyolab-news'),
					},
				]),
			],
			codes: [
				fixed(
					'hoyo-codes',
					codes.map((code) => ({
						game: 'zzz',
						code,
						rewards: 'Polychrome ×60',
						firstSeen: '2026-12-01',
						provenance: prov('hoyo-codes'),
					})),
				),
			],
		},
	};
}

describe('syncGame', () => {
	test('a second run creates no snapshots and no events', async () => {
		const db = openDb(':memory:');
		migrateDb(db);
		const first = await syncGame(db, fakeAdapter(['AAA']), { icons: false });
		expect(first.every((r) => r.ok)).toBe(true);
		const events1 = db
			.select()
			.from(t.domainEvents)
			.all()
			.map((e) => e.type);
		expect(events1.sort()).toEqual(['banner.scheduled', 'character.new', 'code.new', 'version.update']);
		const snaps1 = db.select().from(t.snapshots).all().length;
		const second = await syncGame(db, fakeAdapter(['AAA']), { icons: false });
		expect(second.reduce((n, r) => n + r.events + r.snapshots + r.changed, 0)).toBe(0);
		expect(db.select().from(t.domainEvents).all()).toHaveLength(events1.length);
		expect(db.select().from(t.snapshots).all()).toHaveLength(snaps1);
	});

	test('banner start comes from the version update time', async () => {
		const db = openDb(':memory:');
		migrateDb(db);
		await syncGame(db, fakeAdapter([]), { icons: false });
		expect(db.select().from(t.banners).get()?.startAt).toBe('2026-12-01T22:00:00.000Z');
	});

	test('a code missing from every source for two runs expires once', async () => {
		const db = openDb(':memory:');
		migrateDb(db);
		await syncGame(db, fakeAdapter(['AAA', 'BBB']), { only: ['codes'], icons: false });
		await syncGame(db, fakeAdapter(['AAA']), { only: ['codes'], icons: false });
		expect(
			db
				.select()
				.from(t.codes)
				.all()
				.find((c) => c.code === 'BBB')?.expiredAt,
		).toBeNull();
		await syncGame(db, fakeAdapter(['AAA']), { only: ['codes'], icons: false });
		await syncGame(db, fakeAdapter(['AAA']), { only: ['codes'], icons: false });
		expect(
			db
				.select()
				.from(t.codes)
				.all()
				.find((c) => c.code === 'BBB')?.expiredAt,
		).toBeString();
		expect(
			db
				.select()
				.from(t.domainEvents)
				.all()
				.filter((e) => e.type === 'code.expired'),
		).toHaveLength(1);
	});

	test('a failing source is marked degraded and does not stop the others', async () => {
		const db = openDb(':memory:');
		migrateDb(db);
		const a = fakeAdapter(['AAA']);
		a.sources.characters = [
			{
				id: 'broken',
				cadence: '',
				run: async () => {
					throw new Error('HTTP 500');
				},
			},
		];
		const runs = await syncGame(db, a, { icons: false });
		expect(runs.find((r) => r.source === 'broken')?.ok).toBe(false);
		expect(
			db
				.select()
				.from(t.sourceHealth)
				.all()
				.find((s) => s.source === 'broken')?.status,
		).toBe('degraded');
		expect(db.select().from(t.codes).all()).toHaveLength(1);
	});
});
