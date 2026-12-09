// Everything the engine needs, assembled by the worker from the database (apps/worker/src/engine-input.ts).
// Plain data only: the engine does no I/O, so every function is testable with literal objects.
import type { GameAdapter, GameId } from '@gp/core';
import type { AACondition } from './aa';

export interface EngineCharacter {
	id: string;
	name: string;
	rarity: string;
	role: string;
	attribute: string;
	faction?: string | null;
	aa: AACondition;
	/** Kit tags from approved rules or guides, e.g. "needs:disorder". */
	tags: string[];
}

/** A pair, tag or lead rule. b is a character id, or a tag such as "needs:disorder" / "role:Stun". */
export interface Rule {
	kind: 'synergy' | 'anti' | 'lead';
	a: string;
	b?: string | null;
	points: number;
	why: string;
}

export interface UsageTeam {
	mode: string;
	stage: string;
	members: string[];
	appearance: number;
}

export interface EngineInput {
	game: GameId;
	characters: EngineCharacter[];
	owned: Map<string, { rank: number; level: number; weaponId?: string | null }>;
	/** Wishlist entries planned but not yet owned. */
	projected: Set<string>;
	tiers: Map<string, { tier: string; role: string }>;
	usage: UsageTeam[];
	guideTeams: string[][];
	/** Approved rules only. */
	rules: Rule[];
	pity: GameAdapter['pity'];
}

/** Order-independent key for a set of ids. */
export const teamKey = (ids: string[]) => [...ids].sort().join('+');
