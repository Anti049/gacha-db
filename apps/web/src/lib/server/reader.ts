// GameReader over the server's SQLite for one profile (Phase 6.13). The shared screens in @gp/ui read
// through this; the native apps' offline mode implements the same interface over their local copy.
import type {
	AccountState,
	Banner,
	Build,
	CatalogItem,
	Character,
	GameId,
	PairRule,
	RosterRow,
	TeamList,
	UsageRow,
	Weapon,
	WishRow,
} from '@gp/core';
import { getDb, t } from '@gp/db';
import type { GameReader } from '@gp/ui/data';
import { and, desc, eq, gt, inArray, isNull, max } from 'drizzle-orm';

export function serverReader(profileId: number, game: GameId): GameReader {
	const db = getDb();
	const latest = <T extends { asOf: string }>(rows: T[]) => {
		// ISO dates sort as text: the last after sorting is the newest snapshot.
		const top =
			rows
				.map((r) => r.asOf)
				.sort()
				.at(-1) ?? '';
		return rows.filter((r) => r.asOf === top);
	};
	return {
		game,
		characters: async () =>
			db.select().from(t.characters).where(eq(t.characters.game, game)).all() as unknown as Character[],
		weapons: async () =>
			db.select().from(t.weapons).where(eq(t.weapons.game, game)).all() as unknown as Weapon[],
		banners: async () =>
			db.select().from(t.banners).where(eq(t.banners.game, game)).all() as unknown as Banner[],
		tiers: async () =>
			Object.fromEntries(
				latest(db.select().from(t.tiers).where(eq(t.tiers.game, game)).all()).map((r) => [
					r.characterId,
					r.tier,
				]),
			),
		usage: async () =>
			latest(db.select().from(t.teamUsage).where(eq(t.teamUsage.game, game)).all()) as unknown as UsageRow[],
		rules: async () =>
			db
				.select()
				.from(t.rules)
				.where(and(eq(t.rules.game, game), eq(t.rules.status, 'approved')))
				.all() as unknown as PairRule[],
		roster: async () =>
			db
				.select()
				.from(t.roster)
				.where(and(eq(t.roster.profileId, profileId), eq(t.roster.game, game)))
				.all()
				.map(
					(r): RosterRow => ({
						characterId: r.characterId,
						level: r.level ?? 1,
						rank: r.rank ?? 0,
						weaponId: r.weaponId,
						weaponRank: r.weaponRank,
						gear: r.gear,
						source: r.source,
					}),
				),
		wishlist: async () =>
			db
				.select()
				.from(t.wishlist)
				.where(and(eq(t.wishlist.profileId, profileId), eq(t.wishlist.game, game)))
				.all()
				.map(
					(w): WishRow => ({
						characterId: w.characterId,
						wanted: w.wanted,
						planned: w.planned,
						withWeapon: w.withWeapon,
					}),
				),
		account: async (): Promise<AccountState | null> => {
			const acc = db
				.select()
				.from(t.accounts)
				.where(and(eq(t.accounts.profileId, profileId), eq(t.accounts.game, game)))
				.get();
			const odds = db
				.select()
				.from(t.engineCache)
				.where(
					and(
						eq(t.engineCache.profileId, profileId),
						eq(t.engineCache.kind, 'odds'),
						eq(t.engineCache.key, 'current'),
					),
				)
				.get()?.data as { pity?: Record<string, { pity: number; guaranteed: boolean }> } | undefined;
			if (!acc)
				return odds?.pity
					? { polychrome: null, tapes: null, pity: odds.pity, notes: null, lastSyncAt: null, nickname: null }
					: null;
			const state = (kind: string) =>
				db
					.select()
					.from(t.accountState)
					.where(and(eq(t.accountState.accountId, acc.id), eq(t.accountState.kind, kind)))
					.get()?.data as Record<string, unknown> | undefined;
			const gacha = state('gacha') as
				| { currencies?: { polychrome?: number; encryptedTapes?: number } }
				| undefined;
			return {
				polychrome: gacha?.currencies?.polychrome ?? null,
				tapes: gacha?.currencies?.encryptedTapes ?? null,
				pity: odds?.pity ?? {},
				notes: state('notes') ?? null,
				lastSyncAt: acc.lastSyncAt,
				nickname: acc.nickname,
			};
		},
		teams: async (pool) =>
			(db
				.select()
				.from(t.engineCache)
				.where(
					and(
						eq(t.engineCache.profileId, profileId),
						eq(t.engineCache.kind, 'teams'),
						eq(t.engineCache.key, pool),
					),
				)
				.get()?.data ?? []) as TeamList,
		engine: async (kind, key) =>
			db
				.select()
				.from(t.engineCache)
				.where(
					and(
						eq(t.engineCache.profileId, profileId),
						eq(t.engineCache.kind, kind),
						eq(t.engineCache.key, key),
					),
				)
				.get()?.data ?? null,
		catalog: async (kind) =>
			db
				.select()
				.from(t.catalog)
				.where(and(eq(t.catalog.game, game), eq(t.catalog.kind, kind)))
				.all() as unknown as CatalogItem[],
		builds: async () => db.select().from(t.builds).where(eq(t.builds.game, game)).all() as unknown as Build[],
		syncedAt: async () =>
			db
				.select({ at: max(t.jobs.finishedAt) })
				.from(t.jobs)
				.where(eq(t.jobs.status, 'ok'))
				.orderBy(desc(t.jobs.id))
				.get()?.at ?? new Date().toISOString(),
		version: async () =>
			db.select().from(t.versions).where(eq(t.versions.game, game)).orderBy(desc(t.versions.updateAt)).get()
				?.version ?? null,
		codes: async () => {
			const accounts = db
				.select({ id: t.accounts.id })
				.from(t.accounts)
				.where(and(eq(t.accounts.profileId, profileId), eq(t.accounts.game, game)))
				.all()
				.map((a) => a.id);
			const used = new Set(
				accounts.length
					? db
							.select()
							.from(t.redeemed)
							.where(inArray(t.redeemed.accountId, accounts))
							.all()
							.filter((r) => r.status !== 'error')
							.map((r) => r.code)
					: [],
			);
			return db
				.select()
				.from(t.codes)
				.where(and(eq(t.codes.game, game), isNull(t.codes.expiredAt)))
				.orderBy(desc(t.codes.firstSeen))
				.all()
				.map((c) => ({
					code: c.code,
					rewards: c.rewards,
					firstSeen: c.firstSeen,
					redeemed: used.has(c.code),
				}));
		},
		announced: async () => {
			const since = new Date(Date.now() - 45 * 86_400_000).toISOString();
			return db
				.select()
				.from(t.announcements)
				.where(
					and(
						eq(t.announcements.game, game),
						eq(t.announcements.kind, 'character'),
						gt(t.announcements.postedAt, since),
					),
				)
				.orderBy(desc(t.announcements.postedAt))
				.all()
				.map((a) => ({ name: a.characterName ?? a.subject, subject: a.subject, postedAt: a.postedAt }));
		},
	};
}
