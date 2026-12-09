// Seeded test database (Phase 11.2): a fresh database at DATA_DIR (default ./data/test) filled by the real
// sync, merge and engine code from the saved fixtures, with no network (the fixture router answers every
// source). Then one sample profile with a roster and a wishlist, owned by nobody: the first account created
// on a fresh install claims it, which is exactly what the first end-to-end journey does.
//   bun run seed:test            (or DATA_DIR=/somewhere bun apps/worker/scripts/seed-test.ts)
// Everything here is sample data: the profile is called "Test profile" and its roster is made up.
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(process.env.DATA_DIR ?? './data/test');
process.env.DATA_DIR = dir;
// Start from nothing each time, so the tests always see the same data.
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

// Imported after DATA_DIR is set: the database module reads it when first opened.
const { getDb, t } = await import('@gp/db');
const { migrateDb } = await import('@gp/db/migrate');
const { useFetch, resetHttpState } = await import('@gp/http');
const { zzz } = await import('@gp/adapter-zzz');
const { fixtureFetch } = await import('../../../packages/adapters/zzz/test/fixture-fetch');
const { syncGame } = await import('../src/sync');
const { refreshEngine } = await import('../src/engine-refresh');
const { fillMaterials } = await import('../src/materials');
const { searchJob } = await import('../src/knowledge');
const { eq } = await import('drizzle-orm');

const db = getDb();
migrateDb(db);
resetHttpState();
useFetch(fixtureFetch);
// No icon downloads (icons: false): the fixtures' icon URLs stay as links.
const runs = await syncGame(db, zzz, { log: () => {}, icons: false });
useFetch(null);
fillMaterials(db);

// The saved notices date their banners in December 2026. So that "on air" means the same thing whenever the
// tests run, the newest agent banner is moved to run from two days before today to twelve days after
// (sample data: only the test database is changed).
const { desc } = await import('drizzle-orm');
const newest = db
	.select()
	.from(t.banners)
	.where(eq(t.banners.kind, 'agent'))
	.orderBy(desc(t.banners.endAt))
	.get();
if (newest)
	db.update(t.banners)
		.set({
			startAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
			endAt: new Date(Date.now() + 12 * 86_400_000).toISOString(),
		})
		.where(eq(t.banners.id, newest.id))
		.run();

// The sample profile: the members of the most-used teams in the saved usage stats (up to twelve agents, so the
// Team Builder has real teams to show), and two more agents from those stats on the wishlist (one planned).
const profileId = db
	.insert(t.profiles)
	.values({ name: 'Test profile', settings: {} })
	.returning({ id: t.profiles.id })
	.get().id;
const known = new Set(
	db
		.select({ id: t.characters.id })
		.from(t.characters)
		.where(eq(t.characters.game, 'zzz'))
		.all()
		.map((c) => c.id),
);
const byUse = db
	.select()
	.from(t.teamUsage)
	.all()
	.sort((a, b) => b.appearance - a.appearance)
	.flatMap((u) => u.members)
	.filter((id, i, all) => known.has(id) && all.indexOf(id) === i);
for (const [i, id] of byUse.slice(0, 12).entries())
	db.insert(t.roster)
		.values({ profileId, game: 'zzz', characterId: id, level: 60, rank: i % 3, source: 'manual' })
		.run();
for (const [i, id] of byUse.slice(12, 14).entries())
	db.insert(t.wishlist)
		.values({ profileId, game: 'zzz', characterId: id, wanted: true, planned: i === 0 })
		.run();
const engine = refreshEngine(db, profileId);
const search = await searchJob(db);

const counts = Object.fromEntries(
	(['characters', 'weapons', 'banners', 'events', 'tiers', 'teamUsage', 'catalog', 'codes'] as const).map(
		(k) => [k, db.select().from(t[k]).all().length],
	),
);
console.log(
	JSON.stringify(
		{
			dataDir: join(dir),
			sources: runs.length,
			failed: runs.filter((r) => !r.ok).map((r) => `${r.source}/${r.kind}: ${r.error ?? ''}`),
			counts,
			engine,
			search,
		},
		null,
		2,
	),
);
