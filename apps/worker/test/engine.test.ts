// Phase 5 wiring: the engine input comes from the database (seeded rules and tags included), and a refresh
// fills engine_cache with teams, endgame picks, priority, odds, plan and build scores.
import { expect, test } from 'bun:test';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { and, eq } from 'drizzle-orm';
import { buildInput, currentPity } from '../src/engine-input';
import { refreshEngine } from '../src/engine-refresh';

const prov = { source: 'test', fetchedAt: '2026-12-08T00:00:00Z', confidence: 'official' as const };
const AA = (cond: string) => ({ additionalAbility: `When another character in your squad ${cond}: effect.` });

function world() {
	const db = openDb(':memory:');
	migrateDb(db);
	db.insert(t.profiles).values({ name: 'Me', settings: {} }).run();
	const ch = (id: string, name: string, role: string, attribute: string, cond: string) => ({
		game: 'zzz',
		id,
		name,
		rarity: 'S',
		role,
		attribute,
		released: true,
		kit: AA(cond),
		provenance: prov,
	});
	db.insert(t.characters)
		.values([
			ch('1561', 'Velina', 'Anomaly', 'Ether', 'is an Anomaly character'),
			ch('1651', 'Kafka', 'Anomaly', 'Electric', 'is an Anomaly character'),
			ch('1331', 'Vivian', 'Anomaly', 'Ether', 'is an Anomaly character'),
			ch('1411', 'Yuzuha', 'Support', 'Physical', 'is an Anomaly character'),
			ch('1601', 'Sunbringer', 'Armorer', 'Fire', 'is an Attack character'),
			ch('1461', 'Severian', 'Attack', 'Wind', 'is a Stun or Support character'),
		])
		.run();
	const own = (characterId: string) => ({
		profileId: 1,
		game: 'zzz',
		characterId,
		level: 60,
		rank: 0,
		source: 'hoyolab',
	});
	db.insert(t.roster).values(['1561', '1651', '1331', '1411', '1461'].map(own)).run();
	db.insert(t.banners)
		.values({
			game: 'zzz',
			id: '3.4:Burning Night Into Day',
			channelName: 'Burning Night Into Day',
			kind: 'character',
			featuredIds: ['1601'],
			featuredA: [],
			startAt: '2026-12-02T00:00:00Z',
			endAt: '2099-01-12T19:59:00Z',
			isRerun: false,
			version: '3.4',
			provenance: prov,
		})
		.run();
	db.insert(t.wishlist)
		.values({
			profileId: 1,
			game: 'zzz',
			characterId: '1601',
			wanted: true,
			planned: true,
			withWeapon: false,
		})
		.run();
	db.insert(t.builds)
		.values({
			game: 'zzz',
			characterId: '1461',
			weapons: ['Incarcerating Grip'],
			discSets: { four: "Dawn's Bloom" },
			materials: [],
			mainStats: { '4': ['CRIT Rate'] },
			subPriority: ['CRIT Rate'],
			provenance: prov,
		})
		.run();
	return db;
}

test('the input carries the seeded Velina tag rule, the Kafka tag and parsed conditions', () => {
	const x = buildInput(world(), 1);
	expect(x.rules.some((r) => r.a === '1561' && r.b === 'needs:disorder' && r.points === -18)).toBe(true);
	expect(x.characters.find((c) => c.id === '1651')?.tags).toContain('needs:disorder');
	expect(x.characters.find((c) => c.id === '1461')?.aa).toEqual({ roles: ['Stun', 'Support'] });
	expect([...x.projected]).toEqual(['1601']);
});

test('refresh fills the cache; no Velina team with Kafka tops the list', () => {
	const db = world();
	const r = refreshEngine(db, 1);
	expect(r.owned).toBeGreaterThan(0);
	const get = (kind: string, key: string) =>
		db
			.select()
			.from(t.engineCache)
			.where(and(eq(t.engineCache.kind, kind), eq(t.engineCache.key, key)))
			.get()?.data;
	const teams = get('teams', 'owned') as { ids: string[]; total: number }[];
	const top = teams[0]?.ids ?? [];
	expect(top.includes('1561') && top.includes('1651')).toBe(false);
	expect((get('priority', 'agents') as { id: string; banner: string }[])[0]).toMatchObject({
		id: '1601',
		banner: '3.4:Burning Night Into Day',
	});
	expect((get('plan', 'current') as { targets: { id: string }[] }).targets[0]?.id).toBe('1601');
	expect(get('builds', '1461')).toBeDefined();
	expect((get('odds', 'current') as { agent: { worst: number } }).agent.worst).toBe(180);
});

test('pity: a manual override wins over everything', () => {
	const db = world();
	db.update(t.profiles)
		.set({ settings: { pity: { agent: { pity: 34, guaranteed: false } } } })
		.run();
	expect(currentPity(db, 1).agent).toEqual({ pity: 34, guaranteed: false });
	expect(currentPity(db, 1).weapon).toEqual({ pity: 0, guaranteed: false });
});
