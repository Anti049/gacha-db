// Free S-Rank & Tiers: the engine's free-pick ranking over the standard pool, and the community tier list.

import { getDb, t } from '@gp/db';
import { desc, eq } from 'drizzle-orm';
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
	return {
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
