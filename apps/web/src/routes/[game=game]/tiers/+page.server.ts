// Free S-Rank & Tiers (mockup ZZZ-Free-S-Rank-Tier-List.dc.html): the engine's free-pick ranking over the
// standard pool, the community agent tiers with your owned agents marked, agents not rated yet, and team
// tiers from endgame usage with what you would need to field each one.

import { getDb, t } from '@gp/db';
import { and, desc, eq } from 'drizzle-orm';
import { characterIndex, readCache } from '#lib/server/cache.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const rows = getDb()
		.select()
		.from(t.tiers)
		.where(eq(t.tiers.game, params.game))
		.orderBy(desc(t.tiers.asOf))
		.all();
	const asOf = rows[0]?.asOf ?? null;
	const db = getDb();
	const roster = db
		.select({ id: t.roster.characterId, rank: t.roster.rank })
		.from(t.roster)
		.where(and(eq(t.roster.profileId, locals.profileId), eq(t.roster.game, params.game)))
		.all();
	const usage = db
		.select()
		.from(t.teamUsage)
		.where(eq(t.teamUsage.game, params.game))
		.orderBy(desc(t.teamUsage.asOf), desc(t.teamUsage.appearance))
		.all();
	const usageAsOf = usage[0]?.asOf;
	const seen = new Set<string>();
	const teams = usage
		.filter((u) => u.asOf === usageAsOf)
		.filter((u) => {
			const k = [...u.members].sort().join('+');
			if (seen.has(k)) return false;
			seen.add(k);
			return true;
		})
		.slice(0, 6);
	const rated = new Set(rows.filter((r) => r.asOf === asOf).map((r) => r.characterId));
	const unrated = db
		.select({ id: t.characters.id, name: t.characters.name, released: t.characters.released })
		.from(t.characters)
		.where(eq(t.characters.game, params.game))
		.all()
		.filter((c) => c.released && !rated.has(c.id));
	return {
		owned: Object.fromEntries(roster.map((r) => [r.id, r.rank])),
		teams,
		unrated,
		title: 'Free S-Rank & Tiers',
		freepick:
			readCache<{ id: string; gain: number; duplicate: boolean; newTeams: string[][] }[]>(
				locals.profileId,
				'freepick',
				'standard',
			) ?? [],
		tiers: rows.filter((r) => r.asOf === asOf),
		asOf,
		source: rows[0]?.provenance ?? null,
		chars: characterIndex(params.game),
	};
};
