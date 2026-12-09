// Game-neutral domain types shared by adapters, engine, worker and web.
// Game-specific words ("Agent", "Resonator", "Mindscape") live in each adapter's config, not here.

export type GameId = 'zzz' | 'genshin' | 'hsr' | 'wuwa' | 'endfield' | 'silverpalace';

/** How much to trust a value. The UI shows this as OFFICIAL / OCR / EST / BETA badges. */
export type Confidence = 'official' | 'community' | 'ocr' | 'estimate' | 'beta' | 'user';

/** Attached to every synced record so we always know where a value came from. */
export interface Provenance {
	source: string; // e.g. 'enka-store', 'hoyowiki', 'hoyolab-news', 'zzz-build'
	fetchedAt: string; // ISO timestamp
	confidence: Confidence;
	url?: string;
	/** Which source set each field, written by the merge step so the next merge knows whom a value came from. */
	fieldSources?: Record<string, string>;
}

export interface Character {
	game: GameId;
	id: string; // the game's own id as a string (Enka avatar id for ZZZ, e.g. '1601')
	name: string;
	rarity: 'S' | 'A' | '5' | '4' | '6';
	role: string; // ZZZ specialty: Attack, Stun, Anomaly, Support, Defense, Rupture, Armorer
	attribute: string; // base attribute (Fire), after mapping variants
	attributeVariant?: string; // e.g. 'Genesis Flare', 'Frost', 'Auric Ink', 'Honed Edge'
	faction?: string;
	iconUrl?: string;
	released: boolean; // false for announced-but-unreleased (e.g. Cecilia, Hugie in Dec 2026)
	kit?: CharacterKit;
	provenance: Provenance;
}

/** Official kit details from the wiki. Plain text only; the UI adds highlights. */
export interface CharacterKit {
	fullName?: string; // the wiki's full name when it differs ("Severian Lowell")
	version?: string; // version the character was released in
	signatureWeapon?: string; // weapon name
	additionalAbility?: string; // the condition text the team builder parses
	coreName?: string;
	skills?: { group: string; name: string; text: string }[];
	mindscapes?: { name: string; text: string }[];
	stats?: Record<string, string>; // max-level stats, label → value
	videos?: { group: string; title: string; url: string; img: string }[];
	tags?: string[];
}

export interface Weapon {
	game: GameId;
	id: string;
	name: string;
	rarity: string;
	role: string;
	signatureFor?: string; // character id
	iconUrl?: string;
	version?: string;
	effectName?: string;
	effect?: string; // effect text as the wiki shows it (R1, or all ranks inline)
	refinements?: string[]; // the same text resolved for R1–R5, when the wiki lists all five values
	stats?: { label: string; value: string }[]; // max-level stats
	provenance: Provenance;
}

export type BannerKind = 'character' | 'weapon' | 'standard';

export interface Banner {
	game: GameId;
	id: string; // stable: `${version}:${channelName}`
	channelName: string; // "Burning Night Into Day"
	kind: BannerKind;
	featuredIds: string[]; // character or weapon ids
	featuredA: string[]; // rate-up A ranks, when stated
	startAt: string | null; // null = "after the version update" until the update date is known
	endAt: string;
	isRerun: boolean;
	version: string;
	provenance: Provenance;
}

export interface GameEvent {
	game: GameId;
	id: string;
	name: string;
	startAt: string | null;
	endAt: string;
	requirements?: string;
	rewardTypes: string[]; // ['Polychromes', 'Hamster Cage Pass', ...]
	premiumCurrency?: { amount: number; confidence: Confidence };
	provenance: Provenance;
}

/** A synergy, anti-synergy or lead rule the engine applies. */
export interface PairRule {
	game: GameId;
	kind: 'synergy' | 'anti' | 'lead';
	a: string; // character id
	b?: string; // character id, or a tag such as 'role:Stun' / 'needs:disorder'
	points: number;
	why: string;
	status: 'proposed' | 'approved' | 'rejected';
	origin: 'user' | 'guide' | 'ai' | 'kit-text' | 'usage';
	provenance: Provenance;
}

/** One team's showing in an endgame mode (Shiyu Defense, Deadly Assault…), from community usage stats. */
export interface UsageRow {
	game: GameId;
	mode: string; // 'shiyu' | 'deadly-assault' | …
	stage: string; // floor / boss / half, as the source labels it
	members: string[]; // sorted character ids
	appearance: number; // share of clears that used this team, 0–100
	avgScore?: number;
	asOf: string; // ISO date of the stats snapshot
	provenance: Provenance;
}

/** A character's tier on a community tier list, for one role, as of a date. */
export interface TierRow {
	game: GameId;
	characterId: string;
	tier: string; // 'T0', 'T0.5', 'T1' …
	role: string;
	asOf: string;
	provenance: Provenance;
}

/** A redemption code and what it gives. */
export interface Code {
	game: GameId;
	code: string;
	rewards: string;
	firstSeen: string;
	expiredAt?: string;
	provenance: Provenance;
}

/** An official news post, classified (character announcement, version notes, maintenance…). */
export interface Announcement {
	game: GameId;
	postId: string;
	kind: 'character' | 'version' | 'banner' | 'event' | 'maintenance' | 'other';
	subject: string;
	characterName?: string;
	postedAt: string;
	provenance: Provenance;
}

/** A game version's update time; banners whose start reads "after the version update" take it as their start. */
export interface GameVersion {
	game: GameId;
	version: string;
	updateAt: string; // ISO, UTC
	provenance: Provenance;
}

/** Wiki items the Database page lists besides characters and weapons. */
export type CatalogKind = 'disc' | 'bangboo' | 'material' | 'enemy';
export interface CatalogItem {
	game: GameId;
	kind: CatalogKind;
	id: string;
	name: string;
	rarity?: string;
	iconUrl?: string;
	/** Kind-specific fields: disc {twoPiece, fourPiece}, bangboo {skills}, material {obtain}. */
	data: Record<string, unknown>;
	provenance: Provenance;
}

/** Community build recommendation for one character: item names and counts only, never prose. */
export interface Build {
	game: GameId;
	characterId: string;
	weapons: string[]; // best first
	discSets: { four?: string; two?: string[] };
	materials: { name: string; count: number }[]; // full build (level 60, skills, core)
	mainStats?: Record<string, string[]>; // disc slot "4" | "5" | "6" → stats, best first
	subPriority?: string[];
	skillPriority?: string[];
	provenance: Provenance;
}

export * from './adapter';

// ── View-layer types (Phase 6.13): plain shapes the shared screens read, wherever the data is stored ──

/** One owned character as the screens need it. */
export interface RosterRow {
	characterId: string;
	level: number;
	rank: number; // Mindscape / constellation / eidolon
	weaponId: string | null;
	weaponRank: number | null;
	gear: unknown;
	source: string;
}
export interface WishRow {
	characterId: string;
	wanted: boolean;
	planned: boolean;
	withWeapon: boolean;
}
/** Currency, pity and the last HoYoLAB sync for the profile's account in this game. */
export interface AccountState {
	polychrome: number | null;
	tapes: number | null;
	pity: Record<string, { pity: number; guaranteed: boolean }>;
	notes: Record<string, unknown> | null;
	lastSyncAt: string | null;
	nickname: string | null;
}
/** A cached team list from the engine (shape of @gp/engine's TeamScore, kept structural here). */
export interface TeamListEntry {
	ids: string[];
	total: number;
	parts: { label: string; pts: number; kind: string }[];
	clashes: { a: string; b?: string | null; points: number; why: string }[];
	lead?: { id: string; why: string };
	aaActive: string[];
	projected: boolean;
}
export type TeamList = TeamListEntry[];
export * from './alerts';
export * from './forms';
export * from './inputs';
export * from './snapshot';
