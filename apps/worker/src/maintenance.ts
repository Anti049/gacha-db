// Housekeeping jobs: nightly SQLite backups (keep 14) and pruning old raw snapshots; restoring a backup
// (Phase 13.1, from the CLI while the stack is stopped).

import { Database } from 'bun:sqlite';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { type Db, dataDir, dbPath, t } from '@gp/db';
import { and, lt, notInArray, sql } from 'drizzle-orm';

export const backupDir = () => join(dataDir(), 'backups');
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

/**
 * Puts a backup in place of the database (13.1). Checks the backup first (SQLite integrity check, and it
 * must be a planner database), refuses while the stack is running (`inUse`: the CLI asks whether the worker
 * still answers) unless `force`, and keeps the current database aside in backups/ as
 * before-restore-<time>.sqlite. The old -wal and -shm files are removed so they can't be replayed onto the
 * restored file. Missing migrations run when the worker starts again.
 */
export function restoreDb(
	backup: string,
	o: { target?: string; force?: boolean; inUse?: boolean; now?: Date } = {},
): { replaced: string | null } {
	const target = o.target ?? dbPath;
	if (!existsSync(backup)) throw new Error(`No such file: ${backup}`);
	const check = new Database(backup, { readonly: true });
	try {
		const ok = check.query('PRAGMA integrity_check').get() as { integrity_check: string } | null;
		if (ok?.integrity_check !== 'ok') throw new Error(`The backup is damaged: ${ok?.integrity_check}`);
		const tables = new Set(
			(check.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(
				(r) => r.name,
			),
		);
		if (!tables.has('profiles') || !tables.has('characters'))
			throw new Error('That file is not a Gacha Planner database');
	} finally {
		check.close();
	}
	// Not the -wal file: SQLite (and Bun) often leave a non-empty one behind after a clean stop.
	if (o.inUse && !o.force)
		throw new Error('The worker is still running: stop the stack first, or pass --force.');
	let replaced: string | null = null;
	if (existsSync(target)) {
		const dir = join(target, '..', 'backups');
		mkdirSync(dir, { recursive: true });
		replaced = join(
			dir,
			`before-restore-${(o.now ?? new Date()).toISOString().slice(0, 19).replace(/[:T]/g, '-')}.sqlite`,
		);
		copyFileSync(target, replaced);
	}
	for (const f of [`${target}-wal`, `${target}-shm`]) rmSync(f, { force: true });
	copyFileSync(backup, target);
	return { replaced };
}

/** Whether a worker still answers on its health port (the stack is running): restore refuses then. */
export async function workerRunning(): Promise<boolean> {
	const urls = new Set(
		[process.env.WORKER_URL, 'http://worker:8788', 'http://localhost:8788'].filter(Boolean),
	);
	for (const url of urls)
		try {
			await fetch(`${url}/health`, { signal: AbortSignal.timeout(1500) });
			return true;
		} catch {
			// Not there (or the name doesn't resolve outside Docker): try the next.
		}
	return false;
}
