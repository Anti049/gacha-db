// Appends a domain event. Both the worker and the web app emit them (e.g. pulls.imported, wishlist.changed);
// the worker's event loop (Phase 3) drains them.
import type { Db } from './index';
import * as t from './schema';

export function emit(db: Db, type: string, payload: unknown) {
	db.insert(t.domainEvents).values({ type, payload, createdAt: new Date().toISOString() }).run();
}
