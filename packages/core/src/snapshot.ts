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

// 2: Phase 12C added `own` (row versions and goals), which offline edits need.
export const SNAPSHOT_SCHEMA = 2;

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
		team?: { saved: SavedTeamRow[]; bangboo: { id: string; name: string }[] };
	};
	/** The profile's own editable data with row versions (12C), for offline edits. */
	own?: {
		/** "kind:entityId" → version (wishlist:<agent>, goal:<id>, saved_team:<id>, setting:<key>). */
		versions: Record<string, number>;
		goals: GoalRow[];
	};
}

/** A saved team as the Team page and the copy hold it. Ids made offline are "c:<uuid>" until sent. */
export interface SavedTeamRow {
	id: number | string;
	members: string[];
	buddy: string | null;
	assignedTo: string | null;
	score: number | null;
	version?: number;
}
/** A goal: reach `target` (level, skills, core) for an agent or W-Engine, optionally by `dueAt`. */
export interface GoalRow {
	id: number | string;
	target: { kind: 'character' | 'weapon'; id: string; level?: number; skills?: number[]; core?: number };
	dueAt: string | null;
	version?: number;
}

// ── Offline edits (Phase 12C) ──

/**
 * What the offline app may change, and nothing else. Synergy rules are not here: in this planner they are
 * shared data reviewed by an admin, not per-profile rows, so they stay online-only.
 */
export const OFFLINE_KINDS = ['wishlist', 'goal', 'saved_team', 'setting'] as const;
export type OfflineKind = (typeof OFFLINE_KINDS)[number];

/** One queued offline change (an outbox row), sent in the order it was made. */
export interface OfflineChange {
	id: string; // UUID made on the device; the server applies each id once
	game: GameId;
	kind: OfflineKind;
	entityId: string; // agent id, row id, "c:<uuid>" for rows made offline, or setting key
	op: 'put' | 'delete';
	body: Record<string, unknown> | null; // the new row (null for delete)
	baseVersion: number | null; // the row's version in the copy when edited; null for a new row
	changedAt: string; // device clock (the server corrects it by the clock difference it sees)
}

/** The server's answer to one change. A conflict says which side was kept and shows the server's row. */
export type ChangeAnswer =
	| { id: string; status: 'applied'; version: number; serverId?: string }
	| {
			id: string;
			status: 'conflict';
			kept: 'yours' | 'server';
			version: number | null;
			server: unknown;
			message: string;
	  }
	| { id: string; status: 'rejected'; message: string };
