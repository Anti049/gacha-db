// Endgame: the engine's best disjoint teams for Shiyu Defense (2) and Deadly Assault (3), your assigned
// saved teams, your own past results, and what the community uses this cycle.

import { getDb, t } from '@gp/db';
import { and, desc, eq } from 'drizzle-orm';
import { characterIndex, readCache } from '#lib/server/cache.ts';
import type { PageServerLoad } from './$types';

type Pick = { teams: { ids: string[]; total: number; lead?: { why: string } }[]; total: number };
export const load: PageServerLoad = ({ locals, params }) => {
	const db = getDb();
	const accounts = db
		.select({ id: t.accounts.id })
		.from(t.accounts)
		.where(and(eq(t.accounts.profileId, locals.profileId), eq(t.accounts.game, params.game)))
		.all()
		.map((a) => a.id);
	const runs = accounts.length
		? db
				.select()
				.from(t.endgameRuns)
				.where(eq(t.endgameRuns.game, params.game))
				.orderBy(desc(t.endgameRuns.startAt))
				.all()
				.filter((r) => accounts.includes(r.accountId))
		: [];
	const usage = db
		.select()
		.from(t.teamUsage)
		.where(eq(t.teamUsage.game, params.game))
		.orderBy(desc(t.teamUsage.asOf), desc(t.teamUsage.appearance))
		.all();
	const asOf = usage[0]?.asOf;
	return {
		title: 'Endgame',
		shiyu: readCache<Pick>(locals.profileId, 'endgame', 'shiyu'),
		assault: readCache<Pick>(locals.profileId, 'endgame', 'deadly-assault'),
		assigned: db
			.select()
			.from(t.savedTeams)
			.where(and(eq(t.savedTeams.profileId, locals.profileId), eq(t.savedTeams.game, params.game)))
			.all()
			.filter((s) => s.assignedTo),
		runs: runs.map((r) => ({
			mode: r.mode,
			cycleId: r.cycleId,
			startAt: r.startAt,
			endAt: r.endAt,
			summary: r.summary,
		})),
		usage: usage.filter((u) => u.asOf === asOf).slice(0, 40),
		chars: characterIndex(params.game),
	};
};
