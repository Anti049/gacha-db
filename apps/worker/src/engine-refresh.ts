// Runs the engine for a profile and caches every result in engine_cache; the web app only reads the cache.
// Triggered by the event loop when the inputs change (roster, banners, meta, new characters, rules).

import { type Db, t } from '@gp/db';
import {
	allTeams,
	bestDisjoint,
	buildScore,
	copiesPmf,
	expectedPulls,
	featuredPmf,
	type Gear,
	incomeGrants,
	pullsOnHand,
	rankByGain,
	STANDARD_S_AGENTS,
	simulatePlan,
	worstCase,
	ZZZ_RECURRING,
} from '@gp/engine';
import { and, eq, gt } from 'drizzle-orm';
import { buildInput, currentPity, type EngineSettings } from './engine-input';

const now = () => new Date().toISOString();

function put(db: Db, profileId: number, kind: string, key: string, data: unknown) {
	db.insert(t.engineCache)
		.values({ profileId, kind, key, data, computedAt: now() })
		.onConflictDoUpdate({
			target: [t.engineCache.profileId, t.engineCache.kind, t.engineCache.key],
			set: { data, computedAt: now() },
		})
		.run();
}

/** Recomputes everything for one profile. Returns what it wrote, for the log. */
export function refreshEngine(db: Db, profileId: number, game = 'zzz') {
	const x = buildInput(db, profileId, game);
	const started = Date.now();

	// Team lists (top 100 each) and endgame picks.
	const owned = allTeams(x, 'owned');
	const projected = allTeams(x, 'projected');
	put(db, profileId, 'teams', 'owned', owned.slice(0, 100));
	put(db, profileId, 'teams', 'projected', projected.slice(0, 100));
	put(db, profileId, 'endgame', 'shiyu', bestDisjoint(owned, 2));
	put(db, profileId, 'endgame', 'deadly-assault', bestDisjoint(owned, 3));

	// Pull priority: agents on current or upcoming banners plus the wishlist, with the cost of each.
	const iso = now();
	const banners = db
		.select()
		.from(t.banners)
		.where(and(eq(t.banners.game, game), gt(t.banners.endAt, iso)))
		.all();
	const pity = currentPity(db, profileId, game);
	const agentPmf = featuredPmf(x.pity.character, pity.agent);
	const candidates = [
		...new Set([
			...banners.filter((b) => b.kind === 'character').flatMap((b) => b.featuredIds),
			...x.projected,
		]),
	].filter((id) => x.characters.some((c) => c.id === id));
	const priority = rankByGain(candidates, x).map((g) => ({
		...g,
		banner: banners.find((b) => b.featuredIds.includes(g.id))?.id ?? null,
		expectedPulls: Math.round(expectedPulls(agentPmf)),
		worstCase: worstCase(agentPmf),
	}));
	put(db, profileId, 'priority', 'agents', priority);

	// Free S-rank pick: the standard pool the selector offers.
	put(
		db,
		profileId,
		'freepick',
		'standard',
		rankByGain(
			[...STANDARD_S_AGENTS].filter((id) => x.characters.some((c) => c.id === id)),
			x,
		),
	);

	// Odds from current pity: agent, and agent + W-Engine.
	const both = copiesPmf(x.pity.weapon, pity.weapon, 1);
	put(db, profileId, 'odds', 'current', {
		pity,
		agent: { expected: expectedPulls(agentPmf), worst: worstCase(agentPmf), pmf: agentPmf },
		weapon: { expected: expectedPulls(both), worst: worstCase(both) },
	});

	// Plan: every planned wishlist agent on an open banner, in date order, against income and currency.
	const settings = (db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get()?.settings ??
		{}) as EngineSettings;
	const wish = db
		.select()
		.from(t.wishlist)
		.where(and(eq(t.wishlist.profileId, profileId), eq(t.wishlist.game, game), eq(t.wishlist.planned, true)))
		.all();
	const targets = wish.flatMap((w) => {
		const b = banners.find((bn) => bn.kind === 'character' && bn.featuredIds.includes(w.characterId));
		const name = x.characters.find((c) => c.id === w.characterId)?.name ?? w.characterId;
		return b
			? [
					{
						id: w.characterId,
						label: name,
						startAt: b.startAt ?? iso,
						endAt: b.endAt,
						copies: 1,
						weaponCopies: w.withWeapon ? 1 : 0,
					},
				]
			: [];
	});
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
				.get()?.data as { currencies?: { polychrome?: number; encryptedTapes?: number } } | undefined)
		: undefined;
	// Latest banner end (ISO strings sort as dates); income is counted up to it.
	const lastEnd = [iso, ...targets.map((tg) => tg.endAt)].sort().at(-1) ?? iso;
	const events = db
		.select()
		.from(t.events)
		.where(and(eq(t.events.game, game), gt(t.events.endAt, iso)))
		.all()
		.map((e) => ({
			name: e.name,
			endAt: e.endAt,
			amount: e.currencyAmount ?? 0,
			confidence: e.currencyConfidence ?? 'estimate',
		}));
	const versionUpdates = db
		.select()
		.from(t.versions)
		.where(eq(t.versions.game, game))
		.all()
		.map((v) => v.updateAt);
	const income = incomeGrants({
		from: new Date(iso),
		to: new Date(lastEnd),
		recurring: ZZZ_RECURRING,
		enabled: new Set(
			settings.income?.enabled ?? ZZZ_RECURRING.filter((s) => s.enabledByDefault).map((s) => s.id),
		),
		events,
		versionUpdates,
	});
	const startPulls = pullsOnHand(gacha?.currencies?.polychrome ?? 0, gacha?.currencies?.encryptedTapes ?? 0);
	put(db, profileId, 'plan', 'current', {
		startPulls,
		income,
		targets: targets.length
			? simulatePlan({
					targets,
					income,
					startPulls,
					agent: { rules: x.pity.character, state: pity.agent },
					weapon: { rules: x.pity.weapon, state: pity.weapon },
				})
			: [],
	});

	// Build scores for every owned agent with a recommended build.
	const builds = new Map(
		db
			.select()
			.from(t.builds)
			.where(eq(t.builds.game, game))
			.all()
			.map((b) => [b.characterId, b]),
	);
	const weaponNames = new Map(
		db
			.select({ id: t.weapons.id, name: t.weapons.name })
			.from(t.weapons)
			.where(eq(t.weapons.game, game))
			.all()
			.map((w) => [w.id, w.name]),
	);
	let scored = 0;
	for (const r of db
		.select()
		.from(t.roster)
		.where(and(eq(t.roster.profileId, profileId), eq(t.roster.game, game)))
		.all()) {
		const b = builds.get(r.characterId);
		if (!b) continue;
		const gear: Gear = {
			weaponName: r.weaponId ? (weaponNames.get(r.weaponId) ?? null) : null,
			discs: (r.gear as { discs?: Gear['discs'] } | null)?.discs ?? [],
		};
		put(
			db,
			profileId,
			'builds',
			r.characterId,
			buildScore(gear, {
				weapons: b.weapons,
				discSets: b.discSets,
				mainStats: b.mainStats ?? {},
				subPriority: b.subPriority ?? [],
			}),
		);
		scored++;
	}
	return {
		owned: owned.length,
		projected: projected.length,
		priority: priority.length,
		planTargets: targets.length,
		buildScores: scored,
		ms: Date.now() - started,
	};
}

/** Events that change the engine's inputs. */
export const ENGINE_TRIGGERS = new Set([
	'roster.changed',
	'banner.scheduled',
	'meta.changed',
	'character.new',
	'rule.approved',
	'pulls.imported',
	'wishlist.changed',
]);

/** Refreshes every profile (debounced by the caller: one refresh per drain is enough). */
export function refreshAll(db: Db) {
	return db
		.select({ id: t.profiles.id })
		.from(t.profiles)
		.all()
		.map((p) => ({ profile: p.id, ...refreshEngine(db, p.id) }));
}
