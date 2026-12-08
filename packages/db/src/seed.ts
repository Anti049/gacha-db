// Seeds one profile plus the default alert rules. Safe to re-run: it does nothing once a profile exists.
// Usage: bun packages/db/src/seed.ts [name]   (name defaults to $USER or "Me")
import { type Db, getDb, t } from './index';
import { migrateDb } from './migrate';

/** The alerts every new profile starts with (Phase 7 sends them). */
export const DEFAULT_ALERTS = [
	'character.announced',
	'banner.soon', // 3 days before a wanted banner starts
	'banner.live',
	'banner.ending', // 2 days before a wanted banner ends
	'code.new',
	'checkin.failed',
] as const;

export function seed(db: Db, name: string): number {
	const existing = db.select().from(t.profiles).limit(1).all()[0];
	if (existing) return existing.id;
	const profile = db.insert(t.profiles).values({ name, settings: {} }).returning().get();
	db.insert(t.alertRules)
		.values(
			DEFAULT_ALERTS.map((eventType) => ({
				profileId: profile.id,
				eventType,
				channels: ['web'],
				enabled: true,
			})),
		)
		.run();
	return profile.id;
}

if (import.meta.main) {
	const db = getDb();
	migrateDb(db);
	const id = seed(db, process.argv[2] ?? process.env.USER ?? 'Me');
	console.log(`profile ${id} ready`);
}
