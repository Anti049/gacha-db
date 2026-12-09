// Small read helpers shared by the web-only pages.
import { getDb, t } from '@gp/db';
import { and, eq } from 'drizzle-orm';

/** One engine_cache entry for a profile (null until the worker has computed it). */
export function readCache<T>(profileId: number, kind: string, key: string): T | null {
	return (getDb()
		.select()
		.from(t.engineCache)
		.where(
			and(eq(t.engineCache.profileId, profileId), eq(t.engineCache.kind, kind), eq(t.engineCache.key, key)),
		)
		.get()?.data ?? null) as T | null;
}

/** id → name / icon / rarity for a game's characters. */
export function characterIndex(game: string) {
	return Object.fromEntries(
		getDb()
			.select({
				id: t.characters.id,
				name: t.characters.name,
				iconUrl: t.characters.iconUrl,
				rarity: t.characters.rarity,
				role: t.characters.role,
				attribute: t.characters.attribute,
			})
			.from(t.characters)
			.where(eq(t.characters.game, game))
			.all()
			.map((c) => [c.id, c]),
	);
}

/** Read-modify-write of one key in a profile's settings JSON. */
export function updateSettings(profileId: number, fn: (s: Record<string, unknown>) => void) {
	const db = getDb();
	const row = db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get();
	const before = (row?.settings ?? {}) as Record<string, unknown>;
	const settings = { ...before };
	fn(settings);
	// Each key that changed gets a new version and time (12C), so offline edits of settings resolve per key.
	const meta = { ...(row?.settingsMeta ?? {}) };
	const at = new Date().toISOString();
	for (const key of new Set([...Object.keys(before), ...Object.keys(settings)]))
		if (JSON.stringify(before[key]) !== JSON.stringify(settings[key]))
			meta[key] = { v: (meta[key]?.v ?? 1) + 1, at };
	db.update(t.profiles).set({ settings, settingsMeta: meta }).where(eq(t.profiles.id, profileId)).run();
	return settings;
}
export const readSettings = (profileId: number) =>
	(getDb().select().from(t.profiles).where(eq(t.profiles.id, profileId)).get()?.settings ?? {}) as Record<
		string,
		unknown
	>;
