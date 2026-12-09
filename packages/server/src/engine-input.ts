// Assembles the engine's input for one profile from the database. The only place that knows both the
// schema and the engine's types.

import { type Db, t } from '@gp/db';
import {
	type AACondition,
	type ChannelState,
	type EngineInput,
	parseAA,
	pityFromLog,
	type Rule,
} from '@gp/engine';
import { and, desc, eq } from 'drizzle-orm';
import { ADAPTERS } from './adapters';

/** Profile settings the engine reads (written by the web app's Settings and Pulls pages). */
export interface EngineSettings {
	pity?: Record<string, ChannelState>; // manual overrides per channel kind
	income?: { enabled?: string[] };
}

export function buildInput(db: Db, profileId: number, game = 'zzz'): EngineInput {
	const adapter = ADAPTERS[game];
	if (!adapter) throw new Error(`No adapter for ${game}`);
	const overrides = new Map(
		db
			.select()
			.from(t.aaOverrides)
			.where(eq(t.aaOverrides.game, game))
			.all()
			.map((o) => [o.characterId, o.condition as AACondition]),
	);
	const tags = new Map<string, string[]>();
	for (const tag of db.select().from(t.characterTags).where(eq(t.characterTags.game, game)).all())
		tags.set(tag.characterId, [...(tags.get(tag.characterId) ?? []), tag.tag]);
	const characters = db
		.select()
		.from(t.characters)
		.where(eq(t.characters.game, game))
		.all()
		.map((c) => ({
			id: c.id,
			name: c.name,
			rarity: c.rarity,
			role: c.role,
			attribute: c.attribute,
			faction: c.faction,
			// A hand-written condition wins over the parsed one.
			aa: overrides.get(c.id) ?? parseAA(c.kit?.additionalAbility),
			tags: tags.get(c.id) ?? [],
		}));
	const owned = new Map(
		db
			.select()
			.from(t.roster)
			.where(and(eq(t.roster.profileId, profileId), eq(t.roster.game, game)))
			.all()
			.map((r) => [r.characterId, { rank: r.rank ?? 0, level: r.level ?? 1, weaponId: r.weaponId }]),
	);
	const projected = new Set(
		db
			.select()
			.from(t.wishlist)
			.where(
				and(eq(t.wishlist.profileId, profileId), eq(t.wishlist.game, game), eq(t.wishlist.planned, true)),
			)
			.all()
			.map((w) => w.characterId)
			.filter((id) => !owned.has(id)),
	);
	// The latest tier snapshot only.
	const tierRows = db.select().from(t.tiers).where(eq(t.tiers.game, game)).orderBy(desc(t.tiers.asOf)).all();
	const latestTier = tierRows[0]?.asOf;
	const tiers = new Map(
		tierRows.filter((r) => r.asOf === latestTier).map((r) => [r.characterId, { tier: r.tier, role: r.role }]),
	);
	const usageRows = db
		.select()
		.from(t.teamUsage)
		.where(eq(t.teamUsage.game, game))
		.orderBy(desc(t.teamUsage.asOf))
		.all();
	const latestUsage = usageRows[0]?.asOf;
	const usage = usageRows
		.filter((u) => u.asOf === latestUsage)
		.map((u) => ({ mode: u.mode, stage: u.stage, members: u.members, appearance: u.appearance }));
	// zzz-build's best-teams list doubles as the guide list.
	const guideTeams = usage.map((u) => u.members);
	const rules: Rule[] = db
		.select()
		.from(t.rules)
		.where(and(eq(t.rules.game, game), eq(t.rules.status, 'approved')))
		.all()
		// Approved 'tag' and 'aa' proposals (Phase 9) live in character_tags and aa_overrides instead.
		.filter((r) => r.kind === 'synergy' || r.kind === 'anti' || r.kind === 'lead')
		.map((r) => ({ kind: r.kind as Rule['kind'], a: r.a, b: r.b, points: r.points, why: r.why }));
	return {
		game: adapter.game,
		characters,
		owned,
		projected,
		tiers,
		usage,
		guideTeams,
		rules,
		pity: adapter.pity,
	};
}

/**
 * Current pity per channel: a manual override wins, then the imported signal log (which also knows the
 * guarantee), then HoYoLAB's pity count from the notes job (no guarantee info), else 0.
 */
export function currentPity(
	db: Db,
	profileId: number,
	game = 'zzz',
): Record<'agent' | 'weapon', ChannelState> {
	const settings = (db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get()?.settings ??
		{}) as EngineSettings;
	const log = pityFromLog(
		db
			.select()
			.from(t.pulls)
			.where(and(eq(t.pulls.profileId, profileId), eq(t.pulls.game, game)))
			.all(),
	);
	const account = db
		.select()
		.from(t.accounts)
		.where(and(eq(t.accounts.profileId, profileId), eq(t.accounts.game, game)))
		.get();
	const gacha = account
		? (db
				.select()
				.from(t.accountState)
				.where(and(eq(t.accountState.accountId, account.id), eq(t.accountState.kind, 'gacha')))
				.get()?.data as { pity?: Record<string, { pity: number }> } | undefined)
		: undefined;
	const pick = (kind: 'agent' | 'weapon'): ChannelState =>
		settings.pity?.[kind] ??
		(log[kind]
			? { pity: log[kind].pity, guaranteed: log[kind].guaranteed }
			: { pity: gacha?.pity?.[kind]?.pity ?? 0, guaranteed: false });
	return { agent: pick('agent'), weapon: pick('weapon') };
}
