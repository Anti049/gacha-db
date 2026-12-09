// Phase 8: manual entries as merge sources (fallback, override, clear, retire), data gaps that open and
// resolve once, source.failed after three failures in a row, and APP_SECRET rotation. In-memory database,
// fake sources, no network.
import { describe, expect, test } from 'bun:test';
import type { GameAdapter, Source } from '@gp/core';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { keyFromSecret, openWith, sealWith } from '@gp/db/secrets';
import { gapsJob } from '../src/gaps';
import { releaseFields } from '../src/manual';
import { rotateSecret } from '../src/rotate';
import { markHealthy, markUnhealthy } from '../src/store';
import { syncGame } from '../src/sync';

const NOW = '2026-12-08T12:00:00.000Z';
const prov = (source: string) => ({ source, fetchedAt: NOW, confidence: 'official' as const });

/** A source that returns fixed records. */
const fixed = (id: string, records: unknown[]): Source<unknown> => ({
	id,
	cadence: '* * * * *',
	run: async () => ({ records: records as never, raw: [{ key: 'all', body: JSON.stringify(records) }] }),
});

/** One agent from a fake "enka-store"; `extra` adds fields such as faction. */
function adapter(extra: Record<string, unknown> = {}, agents = true): GameAdapter {
	const none = {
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
	const agent = {
		game: 'zzz',
		id: '1',
		name: 'Severian',
		rarity: 'S',
		role: 'Attack',
		attribute: 'Wind',
		released: true,
		...extra,
		provenance: prov('enka-store'),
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
		precedence: {},
		sources: { ...none, characters: agents ? [fixed('enka-store', [agent])] : [] },
	} as GameAdapter;
}

function fresh() {
	const db = openDb(':memory:');
	migrateDb(db);
	return db;
}

/** Saves a manual entry the way the admin page does. */
function manual(
	db: ReturnType<typeof fresh>,
	entityId: string,
	fields: Record<string, unknown>,
	mode: 'fallback' | 'override',
) {
	db.insert(t.manualEntries)
		.values({ game: 'zzz', kind: 'characters', entityId, fields, mode, createdAt: NOW })
		.run();
}

const agent = (db: ReturnType<typeof fresh>) => db.select().from(t.characters).get();
const eventTypes = (db: ReturnType<typeof fresh>) =>
	db
		.select()
		.from(t.domainEvents)
		.all()
		.map((e) => e.type);

describe('manual entries in the merge', () => {
	test('a fallback fills a field no source has, then retires once a source has it', async () => {
		const db = fresh();
		manual(db, '1', { faction: 'Wind Riders' }, 'fallback');
		await syncGame(db, adapter(), { icons: false, only: ['characters'] });
		expect(agent(db)?.faction).toBe('Wind Riders');
		expect(agent(db)?.provenance.fieldSources?.faction).toBe('manual-fallback');

		// The source now has a faction of its own: it wins, and the fallback retires with an audit row.
		await syncGame(db, adapter({ faction: 'Mockingbird' }), { icons: false, only: ['characters'] });
		expect(agent(db)?.faction).toBe('Mockingbird');
		expect(agent(db)?.provenance.fieldSources?.faction).toBe('enka-store');
		expect(db.select().from(t.manualEntries).get()?.retiredAt).toBeString();
		expect(
			db
				.select()
				.from(t.auditLog)
				.all()
				.map((a) => a.action),
		).toEqual(['manual.superseded']);
		expect(eventTypes(db)).toContain('manual.superseded');
	});

	test('a fallback never overwrites a value a source already set', async () => {
		const db = fresh();
		manual(db, '1', { name: 'Wrong Name' }, 'fallback');
		await syncGame(db, adapter(), { icons: false, only: ['characters'] });
		expect(agent(db)?.name).toBe('Severian');
	});

	test('a fallback alone can add a whole record (an agent no source lists yet)', async () => {
		const db = fresh();
		manual(
			db,
			'velina',
			{ name: 'Velina', rarity: 'S', role: 'Anomaly', attribute: 'Ether', released: false },
			'fallback',
		);
		await syncGame(db, adapter({}, false), { icons: false, only: ['characters'] });
		expect(agent(db)).toMatchObject({ id: 'velina', name: 'Velina', role: 'Anomaly' });
	});

	test('an override wins over every source until it is cleared', async () => {
		const db = fresh();
		manual(db, '1', { name: 'Severian Lowell' }, 'override');
		await syncGame(db, adapter(), { icons: false, only: ['characters'] });
		expect(agent(db)?.name).toBe('Severian Lowell');
		expect(agent(db)?.provenance.fieldSources?.name).toBe('manual-override');
		// A re-sync keeps it.
		await syncGame(db, adapter(), { icons: false, only: ['characters'] });
		expect(agent(db)?.name).toBe('Severian Lowell');

		// Clearing (what the admin page and the merge-manual job do): retire, release the field, re-sync.
		db.update(t.manualEntries).set({ retiredAt: NOW }).run();
		releaseFields(db, 'zzz', 'characters', '1', ['name']);
		await syncGame(db, adapter(), { icons: false, only: ['characters'] });
		expect(agent(db)?.name).toBe('Severian');
		expect(agent(db)?.provenance.fieldSources?.name).toBe('enka-store');
	});
});

describe('data gaps', () => {
	test('a gap opens once and resolves once', () => {
		const db = fresh();
		db.insert(t.banners)
			.values({
				game: 'zzz',
				id: '3.4:X',
				channelName: 'X',
				kind: 'character',
				featuredIds: ['999'],
				featuredA: [],
				startAt: null,
				endAt: '2027-01-12T19:59:00.000Z',
				isRerun: false,
				version: '3.4',
				provenance: prov('hoyolab-news'),
			})
			.run();
		const now = new Date(NOW);
		gapsJob(db, now);
		gapsJob(db, now);
		const gapEvents = () => eventTypes(db).filter((e) => e === 'data.gap').length;
		const opened = gapEvents();
		expect(opened).toBeGreaterThan(0);
		expect(
			db
				.select()
				.from(t.dataGaps)
				.all()
				.some((g) => g.reason.includes('999')),
		).toBe(true);

		// The banner goes away (in real life: the agent appears), so every gap it caused resolves, once.
		db.delete(t.banners).run();
		gapsJob(db, now);
		gapsJob(db, now);
		expect(gapEvents()).toBe(opened);
		expect(eventTypes(db).filter((e) => e === 'data.gap.resolved').length).toBe(opened);
	});
});

describe('source health alerts', () => {
	test('source.failed after the third failure in a row, source.recovered after', () => {
		const db = fresh();
		markUnhealthy(db, 'hoyowiki', new Error('503'));
		markUnhealthy(db, 'hoyowiki', new Error('503'));
		expect(eventTypes(db)).not.toContain('source.failed');
		markUnhealthy(db, 'hoyowiki', new Error('503'));
		markUnhealthy(db, 'hoyowiki', new Error('503'));
		expect(eventTypes(db).filter((e) => e === 'source.failed')).toHaveLength(1);
		markHealthy(db, 'hoyowiki');
		expect(eventTypes(db)).toContain('source.recovered');
		expect(db.select().from(t.sourceHealth).get()?.failures).toBe(0);
	});
});

describe('rotate-secret', () => {
	test('re-seals account cookies under the new key, and a wrong old key changes nothing', async () => {
		const db = fresh();
		const oldSecret = Buffer.alloc(32, 1).toString('base64');
		const newSecret = Buffer.alloc(32, 2).toString('base64');
		const sealed = await sealWith(await keyFromSecret(oldSecret), { ltoken: 'abc' });
		const profile = db
			.insert(t.profiles)
			.values({ name: 'Me', settings: {} })
			.returning({ id: t.profiles.id })
			.get();
		db.insert(t.accounts)
			.values({
				profileId: profile.id,
				provider: 'hoyolab',
				game: 'zzz',
				uid: '1',
				status: 'ok',
				secret: Buffer.from(sealed),
			})
			.run();

		await expect(rotateSecret(db, Buffer.alloc(32, 9).toString('base64'), newSecret)).rejects.toThrow();
		expect(
			await openWith(
				await keyFromSecret(oldSecret),
				db.select().from(t.accounts).get()?.secret as Uint8Array,
			),
		).toEqual({ ltoken: 'abc' });

		expect(await rotateSecret(db, oldSecret, newSecret)).toEqual({ accounts: 1, profiles: 0 });
		expect(
			await openWith(
				await keyFromSecret(newSecret),
				db.select().from(t.accounts).get()?.secret as Uint8Array,
			),
		).toEqual({ ltoken: 'abc' });
	});
});
