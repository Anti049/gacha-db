// Applies any pending SQL migrations. Exported for the worker; runs directly when called as a script.
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { type Db, getDb } from './index';

/** Folder of SQL files that drizzle-kit writes (`bun run db:generate`). */
export const migrationsFolder = new URL('../migrations', import.meta.url).pathname;

export function migrateDb(db: Db = getDb()) {
	migrate(db, { migrationsFolder });
}

// `bun src/migrate.ts` (the db:migrate script) runs it immediately.
if (import.meta.main) {
	migrateDb();
	console.log('migrations applied');
}
