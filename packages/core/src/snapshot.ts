// The local copy the desktop and mobile apps keep (Phase 12B.3): everything the shared screens read through
// GameReader for one profile and game, captured when the app is online, so the offline screens show exactly
// what the server showed. Bump SNAPSHOT_SCHEMA when a field changes meaning or is removed; adding an optional
// field needs no bump. Nothing secret goes in: no cookies, tokens, admin data or other profiles.
import type {
	AccountState,
	Banner,
	Build,
	CatalogItem,
	CatalogKind,
	Character,
	GameEvent,
	GameId,
	PairRule,
	RosterRow,
	TeamList,
	UsageRow,
	Weapon,
	WishRow,
} from './index';

export const SNAPSHOT_SCHEMA = 1;

/** An icon the app downloads separately (/api/app/icons/<kind>/<id>.webp) when its hash changes. */
export interface SnapshotIcon {
	kind: 'character' | 'weapon' | 'item';
	id: string;
	hash: string;
}

export interface Snapshot {
	schema: number; // SNAPSHOT_SCHEMA when it was built
	game: GameId;
	profileId: number;
	profileName: string;
	builtAt: string; // when the server built this copy
	syncedAt: string; // when the data last synced: shown as "data from …"
	etag: string; // SHA-256 of the content (without builtAt and etag), so it changes only with the data
	version: string | null;
	characters: Character[];
	weapons: Weapon[];
	banners: Banner[];
	events: GameEvent[];
	tiers: Record<string, string>;
	usage: UsageRow[];
	rules: PairRule[]; // approved rules only
	roster: RosterRow[];
	wishlist: WishRow[];
	account: AccountState | null;
	teams: { owned: TeamList; projected: TeamList };
	/** Engine results by "kind:key" (priority:agents, plan:current, odds:current, endgame:shiyu, builds:<id>…). */
	engine: Record<string, unknown>;
	catalog: Partial<Record<CatalogKind, CatalogItem[]>>;
	builds: Build[];
	codes: { code: string; rewards: string; firstSeen: string; redeemed: boolean }[];
	announced: { name: string; subject: string; postedAt: string }[];
	icons: SnapshotIcon[];
	/**
	 * Page data the server computes with code the app cannot run offline (inventory, farming, saved teams):
	 * pulls = the Pulls & Resources page's props for its default target; team = saved teams and Bangboo.
	 */
	pages?: {
		pulls?: Record<string, unknown>;
		team?: { saved: unknown[]; bangboo: { id: string; name: string }[] };
	};
}
