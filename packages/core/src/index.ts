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
	provenance: Provenance;
}

export interface Weapon {
	game: GameId;
	id: string;
	name: string;
	rarity: string;
	role: string;
	signatureFor?: string; // character id
	iconUrl?: string;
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
