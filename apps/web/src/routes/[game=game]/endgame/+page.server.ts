// Endgame (mockup ZZZ-Endgame.dc.html): one card per Shiyu Defense stage and Deadly Assault boss, each with
// the squad to send (no agent used twice in a mode), the stage's meta team and where yours ranks in it, plus
// your own results from HoYoLAB. Stages and bosses come from the synced usage stats.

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
	const current = usage.filter((u) => u.asOf === asOf);
	const owned = new Set(
		db
			.select({ id: t.roster.characterId })
			.from(t.roster)
			.where(and(eq(t.roster.profileId, locals.profileId), eq(t.roster.game, params.game)))
			.all()
			.map((r) => r.id),
	);
	// Every owned team, best first: the fallback when the engine's picks run out (Shiyu has 3 stages now).
	const allTeams = readCache<Pick['teams']>(locals.profileId, 'teams', 'owned') ?? [];
	const shiyu = readCache<Pick>(locals.profileId, 'endgame', 'shiyu');
	const assault = readCache<Pick>(locals.profileId, 'endgame', 'deadly-assault');
	/**
	 * Squads per stage for one mode, no agent twice: the stage's best meta team you fully own, else the
	 * engine's next pick that still fits, else your best remaining team. `rank` is where your squad sits in that stage's usage list.
	 */
	const stagesFor = (mode: string, pick: Pick | null) => {
		const used = new Set<string>();
		const free = (ids: string[]) => ids.every((id) => !used.has(id));
		const stages = [...new Set(current.filter((u) => u.mode === mode).map((u) => u.stage))].sort();
		return stages.map((stage) => {
			const rows = current
				.filter((u) => u.mode === mode && u.stage === stage)
				.sort((a, b) => b.appearance - a.appearance);
			const metaOwned = rows.find((u) => u.members.every((id) => owned.has(id)) && free(u.members));
			const engine = [...(pick?.teams ?? []), ...allTeams].find((tm) => free(tm.ids));
			const squad = metaOwned?.members ?? engine?.ids ?? null;
			for (const id of squad ?? []) used.add(id);
			const key = (ids: string[]) => [...ids].sort().join('+');
			const rank = squad ? rows.findIndex((u) => key(u.members) === key(squad)) : -1;
			const top = rows[0] ?? null;
			return {
				stage,
				squad,
				score: engine && squad && key(engine.ids) === key(squad) ? engine.total : null,
				lead: engine && squad && key(engine.ids) === key(squad) ? (engine.lead?.why ?? null) : null,
				meta: top ? { members: top.members, appearance: top.appearance, avgScore: top.avgScore } : null,
				mine: rank >= 0 ? { rank: rank + 1, appearance: rows[rank]?.appearance ?? 0 } : null,
				missing: top ? top.members.filter((id) => !owned.has(id)) : [],
			};
		});
	};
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
