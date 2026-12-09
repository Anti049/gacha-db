// Endgame squads shared by the Endgame page and the cycle archive's stage page: for each stage of a mode,
// the squad to send (no agent used twice in a mode), its engine score and where it ranks in the stage's usage.
import { getDb, t } from '@gp/db';
import { and, eq } from 'drizzle-orm';
import { readCache } from './cache.ts';

export type Pick = { teams: { ids: string[]; total: number; lead?: { why: string } }[]; total: number };
type UsageRow = typeof t.teamUsage.$inferSelect;

/** `current` is the latest usage snapshot; the picker reads the engine's cached picks for the profile. */
export function squadPicker(profileId: number, game: string, current: UsageRow[]) {
	const db = getDb();
	const owned = new Set(
		db
			.select({ id: t.roster.characterId })
			.from(t.roster)
			.where(and(eq(t.roster.profileId, profileId), eq(t.roster.game, game)))
			.all()
			.map((r) => r.id),
	);
	// Every owned team, best first: the fallback when the engine's picks run out (Shiyu has 3 stages now).
	const allTeams = readCache<Pick['teams']>(profileId, 'teams', 'owned') ?? [];
	const shiyu = readCache<Pick>(profileId, 'endgame', 'shiyu');
	const assault = readCache<Pick>(profileId, 'endgame', 'deadly-assault');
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
	return { shiyu, assault, stagesFor, owned };
}
