// Schema round-trip: migrations build every table, and JSON columns (provenance) survive a write and read.
import { expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { openDb, t } from '../src/index';
import { migrateDb } from '../src/migrate';
import { DEFAULT_ALERTS, seed } from '../src/seed';

function freshDb() {
	const db = openDb(':memory:');
	migrateDb(db);
	return db;
}

test('a characters row keeps its provenance', () => {
	const db = freshDb();
	const provenance = {
		source: 'enka-store',
		fetchedAt: '2026-12-08T14:02:00Z',
		confidence: 'official' as const,
	};
	db.insert(t.characters)
		.values({
			game: 'zzz',
			id: '1601',
			name: 'Sample Agent',
			rarity: 'S',
			role: 'Attack',
			attribute: 'Fire',
			released: true,
			provenance,
		})
		.run();
	const row = db
		.select()
		.from(t.characters)
		.where(and(eq(t.characters.game, 'zzz'), eq(t.characters.id, '1601')))
		.get();
	expect(row?.provenance).toEqual(provenance);
	expect(row?.released).toBe(true);
	expect(row?.updatedAt).toBeString();
});

test('seed creates one profile with the default alerts, and is idempotent', () => {
	const db = freshDb();
	const id = seed(db, 'Nicolas');
	expect(seed(db, 'Someone else')).toBe(id);
	expect(db.select().from(t.profiles).all()).toHaveLength(1);
	expect(
		db
			.select()
			.from(t.alertRules)
			.all()
			.map((r) => r.eventType),
	).toEqual([...DEFAULT_ALERTS]);
});
