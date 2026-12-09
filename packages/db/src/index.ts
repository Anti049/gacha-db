// Opens the single SQLite database. WAL mode lets web (reads) and worker (writes) share it safely.
import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from './schema';

export type Db = ReturnType<typeof openDb>;

/**
 * Opens (creating if needed) a database file with our pragmas. Tests pass ':memory:' or a temp path;
 * everything else uses the shared `db` below.
 */
export function openDb(file: string) {
	if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
	const sqlite = new Database(file, { create: true });
	sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
	return drizzle(sqlite, { schema });
}

/**
 * The monorepo root (the nearest folder up from the working directory whose package.json has workspaces),
 * or the working directory when there is none (a production container).
 */
function repoRoot(): string {
	let dir = process.cwd();
	for (;;) {
		const pkg = join(dir, 'package.json');
		if (existsSync(pkg) && readFileSync(pkg, 'utf8').includes('"workspaces"')) return dir;
		const up = dirname(dir);
		if (up === dir) return process.cwd();
		dir = up;
	}
}

/**
 * Where the database, backups and uploads live: DATA_DIR (a Docker volume in production) or ./data. A
 * relative path counts from the repo root, so the web app, the worker and the CLI share one database
 * whichever folder they start in.
 */
export const dataDir = () => {
	const d = process.env.DATA_DIR || './data';
	return isAbsolute(d) ? d : resolve(repoRoot(), d);
};
export const dbPath = join(dataDir(), 'planner.sqlite');

// The shared connection is opened on first use, so importing the schema alone never touches the disk.
let shared: Db | undefined;
export function getDb(): Db {
	shared ??= openDb(dbPath);
	return shared;
}

/**
 * For tests only: make `db` the shared connection and return the previous one (to put back afterwards).
 * Bun runs every test file in one process, so the first file to call getDb() would otherwise decide the
 * database for all of them.
 */
export function swapDb(db: Db | undefined): Db | undefined {
	const before = shared;
	shared = db;
	return before;
}

export * as t from './schema';
