// The data the shared screens need, wherever it is stored. apps/web implements it over the server's
// SQLite (Drizzle); the native apps' offline mode (12B.7) implements it over their local copy.
import type {
	AccountState,
	Banner,
	Build,
	CatalogItem,
	CatalogKind,
	Character,
	GameId,
	PairRule,
	RosterRow,
	TeamList,
	UsageRow,
	Weapon,
	WishRow,
} from '@gp/core';

export interface GameReader {
	game: GameId;
	characters(): Promise<Character[]>;
	weapons(): Promise<Weapon[]>;
	banners(): Promise<Banner[]>;
	tiers(): Promise<Record<string, string>>; // character id → tier
	usage(): Promise<UsageRow[]>;
	rules(): Promise<PairRule[]>; // approved rules only
	roster(): Promise<RosterRow[]>;
	wishlist(): Promise<WishRow[]>;
	account(): Promise<AccountState | null>; // currency, pity, last HoYoLAB sync
	teams(pool: 'owned' | 'projected'): Promise<TeamList>; // server: engine_cache; offline: runs the engine
	/** Other engine results (priority, plan, odds, endgame, freepick, builds:<id>). */
	engine?(kind: string, key: string): Promise<unknown>;
	catalog?(kind: CatalogKind): Promise<CatalogItem[]>;
	builds?(): Promise<Build[]>;
	syncedAt(): Promise<string>; // shown as "data from …" when offline
	/** The newest game version ("3.4"), for the dashboard's header line. */
	version?(): Promise<string | null>;
	/** Active redemption codes and whether auto-redeem used each on this profile's accounts. */
	codes?(): Promise<{ code: string; rewards: string; firstSeen: string; redeemed: boolean }[]>;
	/** Agents announced lately (Agent Record posts), for the dashboard's "Announced" row. */
	announced?(): Promise<{ name: string; subject: string; postedAt: string }[]>;
}
