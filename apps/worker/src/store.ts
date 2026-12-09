// Persistence helpers for the pipeline. Everything here reads or writes Phase 1/2 tables only.
// Each helper takes the database as its first argument so tests can pass an in-memory one.

import { gzipSync } from 'node:zlib';
import { type Db, t } from '@gp/db';
import { emit as emitEvent } from '@gp/db/events';
import { and, eq } from 'drizzle-orm';

const now = () => new Date().toISOString();

/** Records a job run; finishJob closes it with stats or an error. */
export function startJob(db: Db, name: string): number {
	return db
		.insert(t.jobs)
		.values({ name, startedAt: now(), status: 'running' })
		.returning({ id: t.jobs.id })
		.get().id;
}
export function finishJob(db: Db, id: number, stats?: unknown, err?: unknown) {
	db.update(t.jobs)
		.set({
			finishedAt: now(),
			status: err ? 'error' : 'ok',
			error: err ? String(err) : null,
			stats: stats ?? null,
		})
		.where(eq(t.jobs.id, id))
		.run();
}

/** Stores the raw body only when its hash is new (the unique index makes repeats a no-op). Returns true when stored. */
export function saveSnapshot(db: Db, source: string, key: string, body: string): boolean {
	const sha256 = new Bun.CryptoHasher('sha256').update(body).digest('hex');
	const seen = db
		.select({ id: t.snapshots.id })
		.from(t.snapshots)
		.where(and(eq(t.snapshots.source, source), eq(t.snapshots.key, key), eq(t.snapshots.sha256, sha256)))
		.get();
	if (seen) return false;
	db.insert(t.snapshots)
		.values({ source, key, fetchedAt: now(), sha256, body: gzipSync(body) })
		.onConflictDoNothing()
		.run();
	return true;
}

/**
 * Source health drives the Settings → Data sources table. Phase 8: a source that was degraded emits
 * source.recovered when it works again; the third failure in a row emits source.failed.
 */
export function markHealthy(db: Db, source: string) {
	const prev = db.select().from(t.sourceHealth).where(eq(t.sourceHealth.source, source)).get();
	db.insert(t.sourceHealth)
		.values({ source, lastOk: now(), status: 'ok', failures: 0 })
		.onConflictDoUpdate({ target: t.sourceHealth.source, set: { lastOk: now(), status: 'ok', failures: 0 } })
		.run();
	if (prev?.status === 'degraded') emitEvent(db, 'source.recovered', { source, failedSince: prev.lastOk });
}
export const FAILURES_BEFORE_ALERT = 3;
export function markUnhealthy(db: Db, source: string, e: unknown) {
	const prev = db.select().from(t.sourceHealth).where(eq(t.sourceHealth.source, source)).get();
	const failures = (prev?.failures ?? 0) + 1;
	const set = { lastError: String(e), lastErrorAt: now(), status: 'degraded', failures };
	db.insert(t.sourceHealth)
		.values({ source, ...set })
		.onConflictDoUpdate({ target: t.sourceHealth.source, set })
		.run();
	if (failures === FAILURES_BEFORE_ALERT)
		emitEvent(db, 'source.failed', { source, error: String(e), lastOk: prev?.lastOk ?? null });
}
/** A warning that is not a failure (e.g. names a source could not match): recorded, status unchanged. */
export function noteWarning(db: Db, source: string, message: string) {
	db.insert(t.sourceHealth)
		.values({ source, lastError: message, lastErrorAt: now(), status: 'ok' })
		.onConflictDoUpdate({ target: t.sourceHealth.source, set: { lastError: message, lastErrorAt: now() } })
		.run();
}

/** Appends a domain event; Phase 3's event loop is what later drains these. Shared with the web app. */
export { emit } from '@gp/db/events';
