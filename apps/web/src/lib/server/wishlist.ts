// Writes the user owns (wishlist toggles), then tells the engine its inputs changed.
import { getDb, t } from '@gp/db';
import { emit } from '@gp/db/events';
import { and, eq, sql } from 'drizzle-orm';
import { runJob } from './worker.ts';

export type WishField = 'wanted' | 'planned' | 'withWeapon';

/** Flips one wishlist flag. Planning an agent also marks it wanted; un-wanting clears planned. */
export async function toggleWish(profileId: number, game: string, id: string, field: WishField) {
	const db = getDb();
	const cur = db
		.select()
		.from(t.wishlist)
		.where(
			and(eq(t.wishlist.profileId, profileId), eq(t.wishlist.game, game), eq(t.wishlist.characterId, id)),
		)
		.get() ?? { wanted: false, planned: false, withWeapon: false };
	const next = { wanted: cur.wanted, planned: cur.planned, withWeapon: cur.withWeapon, [field]: !cur[field] };
	if (field === 'planned' && next.planned) next.wanted = true;
	if (field === 'withWeapon' && next.withWeapon) next.planned = next.wanted = true;
	if (field === 'wanted' && !next.wanted) next.planned = next.withWeapon = false;
	// Every write bumps the row's version (12C), so an offline edit made on an older copy is detected.
	const updatedAt = new Date().toISOString();
	db.insert(t.wishlist)
		.values({ profileId, game, characterId: id, ...next, updatedAt })
		.onConflictDoUpdate({
			target: [t.wishlist.profileId, t.wishlist.game, t.wishlist.characterId],
			set: { ...next, updatedAt, version: sql`${t.wishlist.version} + 1` },
		})
		.run();
	emit(db, 'wishlist.changed', { profileId, game, characterId: id });
	// The worker recomputes projected teams and plans; the page re-reads in a moment.
	await runJob('engine');
}
