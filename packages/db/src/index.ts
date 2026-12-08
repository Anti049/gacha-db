// Opens the single SQLite database. WAL mode lets web (reads) and worker (writes) share it safely.
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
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

/** Where the app's database lives: DATA_DIR (a Docker volume in production) or ./data in development. */
export const dbPath = `${process.env.DATA_DIR ?? './data'}/planner.sqlite`;

// The shared connection is opened on first use, so importing the schema alone never touches the disk.
let shared: Db | undefined;
export function getDb(): Db {
	shared ??= openDb(dbPath);
	return shared;
}

export * as t from './schema';
