// Housekeeping jobs: nightly SQLite backups (keep 14) and pruning old raw snapshots.

import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { type Db, dbPath, t } from '@gp/db';
import { and, lt, notInArray, sql } from 'drizzle-orm';

export const backupDir = () => join(process.env.DATA_DIR ?? './data', 'backups');
export const KEEP_BACKUPS = 14;

/**
 * Consistent online backup with VACUUM INTO (safe while web and worker are writing), then keeps the newest 14.
 * Returns the new file's path.
 */
export function backupDb(db: Db, dir = backupDir(), now = new Date()): string {
	mkdirSync(dir, { recursive: true });
	const file = join(dir, `planner-${now.toISOString().slice(0, 19).replace(/[:T]/g, '-')}.sqlite`);
	db.run(sql.raw(`VACUUM INTO '${file.replace(/'/g, "''")}'`));
	const old = readdirSync(dir)
		.filter((f) => /^planner-.*\.sqlite$/.test(f))
		.sort()
		.reverse()
		.slice(KEEP_BACKUPS);
	for (const f of old) rmSync(join(dir, f));
	return file;
}

/** Drops snapshots older than 90 days unless they are the latest for their source and key. Returns how many. */
export function pruneSnapshots(db: Db, now = new Date(), days = 90): number {
	const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
	const latest = db
		.select({ id: sql<number>`max(${t.snapshots.id})` })
		.from(t.snapshots)
		.groupBy(t.snapshots.source, t.snapshots.key)
		.all()
		.map((r) => r.id);
	const doomed = db
		.select({ id: t.snapshots.id })
		.from(t.snapshots)
		.where(and(lt(t.snapshots.fetchedAt, cutoff), notInArray(t.snapshots.id, latest.length ? latest : [-1])))
		.all();
	if (doomed.length)
		db.delete(t.snapshots)
			.where(
				and(lt(t.snapshots.fetchedAt, cutoff), notInArray(t.snapshots.id, latest.length ? latest : [-1])),
			)
			.run();
	return doomed.length;
}

export { dbPath };
