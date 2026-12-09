// Endgame (mockup ZZZ-Endgame.dc.html): one card per Shiyu Defense stage and Deadly Assault boss, each with
// the squad to send (no agent used twice in a mode), the stage's meta team and where yours ranks in it, plus
// your own results from HoYoLAB. Stages and bosses come from the synced usage stats.

import { getDb, t } from '@gp/db';
import { and, desc, eq } from 'drizzle-orm';
import { characterIndex } from '#lib/server/cache.ts';
import { squadPicker } from '#lib/server/endgame.ts';
import type { PageServerLoad } from './$types';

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
	const current = usage.filter((u) => u.asOf === asOf);
	const { shiyu, assault, stagesFor } = squadPicker(locals.profileId, params.game, current);
	return {
		title: 'Endgame',
		shiyu,
		assault,
		shiyuStages: stagesFor('shiyu', shiyu),
		assaultStages: stagesFor('deadly-assault', assault),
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
		usage: current.slice(0, 40),
		asOf: asOf ?? null,
		chars: characterIndex(params.game),
	};
};
