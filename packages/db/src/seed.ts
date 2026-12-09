// Seeds one profile. Safe to re-run: it does nothing once a profile exists. Alert defaults are not rows: the
// notifier uses ALERT_TYPES (@gp/core) until the user changes a type on the Settings page.
// Usage: bun packages/db/src/seed.ts [name]   (name defaults to $USER or "Me")
import { type Db, getDb, t } from './index';
import { migrateDb } from './migrate';

export function seed(db: Db, name: string): number {
	const existing = db.select().from(t.profiles).limit(1).all()[0];
	if (existing) return existing.id;
	return db.insert(t.profiles).values({ name, settings: {} }).returning().get().id;
}

if (import.meta.main) {
	const db = getDb();
	migrateDb(db);
	const id = seed(db, process.argv[2] ?? process.env.USER ?? 'Me');
	console.log(`profile ${id} ready`);
}
