// Profile backup (Settings → Export / Import backup): everything you entered for one profile, as JSON.
// Secrets (sealed alert channels, the iCal token) and HoYoLAB sign-ins are never exported; synced game
// data is not either, since it comes back from the sources.
import { getDb, t } from '@gp/db';
import { eq } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

export const BACKUP_VERSION = 1;

/** The per-profile tables a backup carries (all keyed by profile_id). */
const TABLES = {
	roster: t.roster,
	wishlist: t.wishlist,
	pulls: t.pulls,
	goals: t.goals,
	inventory: t.inventory,
	savedTeams: t.savedTeams,
	alertRules: t.alertRules,
} as const satisfies Record<string, SQLiteTable & { profileId: unknown }>;
type Key = keyof typeof TABLES;

const SECRET_SETTINGS = ['alertChannels', 'icalToken'];

export function exportProfile(profileId: number) {
	const db = getDb();
	const profile = db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get();
	const settings = Object.fromEntries(
		Object.entries((profile?.settings ?? {}) as Record<string, unknown>).filter(
			([k]) => !SECRET_SETTINGS.includes(k),
		),
	);
	const tables = Object.fromEntries(
		(Object.keys(TABLES) as Key[]).map((k) => {
			const table = TABLES[k] as unknown as SQLiteTable & { profileId: never };
			// Row ids are local; the importing profile gets fresh ones. Phase 12C's sync bookkeeping (row
			// versions, ids made by an app offline) belongs to this install only and starts over on import.
			const rows = db.select().from(table).where(eq(table.profileId, profileId)).all() as Record<
				string,
				unknown
			>[];
			return [k, rows.map(({ id: _id, profileId: _p, version: _v, updatedAt: _u, clientId: _c, ...r }) => r)];
		}),
	);
	return {
		app: 'gacha-planner',
		version: BACKUP_VERSION,
		exportedAt: new Date().toISOString(),
		profile: { name: profile?.name ?? '', settings },
		tables,
	};
}

export class BackupError extends Error {}

/**
 * Replaces this profile's own data with a backup, in one transaction: a backup that fails to load leaves
 * everything as it was. Secrets already set on this profile are kept.
 */
export function importProfile(profileId: number, json: unknown): Record<string, number> {
	const b = json as ReturnType<typeof exportProfile>;
	if (b?.app !== 'gacha-planner' || typeof b.version !== 'number')
		throw new BackupError('Not a Gacha Planner backup');
	if (b.version > BACKUP_VERSION) throw new BackupError('This backup is from a newer version of the app');
	const db = getDb();
	const counts: Record<string, number> = {};
	db.transaction((tx) => {
		const current = (tx.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get()?.settings ??
			{}) as Record<string, unknown>;
		const keep = Object.fromEntries(Object.entries(current).filter(([k]) => SECRET_SETTINGS.includes(k)));
		const incoming = Object.fromEntries(
			Object.entries(b.profile?.settings ?? {}).filter(([k]) => !SECRET_SETTINGS.includes(k)),
		);
		tx.update(t.profiles)
			.set({ settings: { ...incoming, ...keep } })
			.where(eq(t.profiles.id, profileId))
			.run();
		for (const k of Object.keys(TABLES) as Key[]) {
			const rows = b.tables?.[k];
			if (!Array.isArray(rows)) continue;
			const table = TABLES[k] as unknown as SQLiteTable & { profileId: never };
			tx.delete(table).where(eq(table.profileId, profileId)).run();
			for (const r of rows)
				tx.insert(table)
					.values({ ...(r as object), profileId } as never)
					.run();
			counts[k] = rows.length;
		}
	});
	return counts;
}
