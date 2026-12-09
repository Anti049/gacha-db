// Event loop: drains unprocessed domain_events in id order, hands each to every subscriber, then marks it
// processed. A subscriber that throws leaves the event for the next tick, up to 5 attempts; then it is
// marked dead (processed, with the error kept) so one bad event never blocks the queue.
import { type Db, t } from '@gp/db';
import { asc, eq, isNull } from 'drizzle-orm';
import { log, logError } from './log';

export interface DomainEvent {
	id: number;
	type: string;
	payload: Record<string, unknown>;
	createdAt: string;
}
export type Subscriber = { name: string; handle: (e: DomainEvent) => void | Promise<void> };

export const MAX_ATTEMPTS = 5;

/** Subscribers in call order. Phase 5 adds engine.refresh, Phase 7 the notifier, Phase 9 ai.queue. */
export const subscribers: Subscriber[] = [
	{ name: 'logger', handle: (e) => log({ event: e.type, id: e.id, payload: e.payload }) },
];

/** Processes up to `limit` events. Returns how many were completed (processed or marked dead). */
export async function drainEvents(db: Db, subs: Subscriber[] = subscribers, limit = 200): Promise<number> {
	const pending = db
		.select()
		.from(t.domainEvents)
		.where(isNull(t.domainEvents.processedAt))
		.orderBy(asc(t.domainEvents.id))
		.limit(limit)
		.all();
	let done = 0;
	for (const row of pending) {
		const event: DomainEvent = {
			id: row.id,
			type: row.type,
			payload: row.payload as Record<string, unknown>,
			createdAt: row.createdAt,
		};
		try {
			for (const s of subs) await s.handle(event);
			db.update(t.domainEvents)
				.set({ processedAt: new Date().toISOString(), lastError: null })
				.where(eq(t.domainEvents.id, row.id))
				.run();
			done++;
		} catch (e) {
			const attempts = row.attempts + 1;
			const dead = attempts >= MAX_ATTEMPTS;
			db.update(t.domainEvents)
				.set({ attempts, lastError: String(e), ...(dead ? { processedAt: new Date().toISOString() } : {}) })
				.where(eq(t.domainEvents.id, row.id))
				.run();
			logError(
				dead ? `event ${row.id} dead after ${attempts} attempts` : `event ${row.id} attempt ${attempts}`,
				e,
			);
			if (dead) done++;
			// Keep order: later events wait until this one succeeds or dies.
			break;
		}
	}
	return done;
}

/** Drains every 5 s. Returns a stop function. */
export function startEventLoop(db: Db, subs: Subscriber[] = subscribers, everyMs = 5000): () => void {
	let busy = false;
	const timer = setInterval(async () => {
		if (busy) return;
		busy = true;
		try {
			await drainEvents(db, subs);
		} finally {
			busy = false;
		}
	}, everyMs);
	return () => clearInterval(timer);
}
