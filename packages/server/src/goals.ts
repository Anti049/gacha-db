// The goals → farming plan computation, shared by the Goals page and the gacha-dailies stamina target
// (Phase 9B.7). A goal's cost is the agent's full-build material list from the builds table.
import { type Db, t } from '@gp/db';
import { type FarmingPlan, farmingPlan, type MaterialInfo } from '@gp/engine';
import { and, eq } from 'drizzle-orm';

export function goalsPlan(db: Db, profileId: number, game: string) {
	const goals = db
		.select()
		.from(t.goals)
		.where(and(eq(t.goals.profileId, profileId), eq(t.goals.game, game)))
		.all();
	const builds = new Map(
		db
			.select()
			.from(t.builds)
			.where(eq(t.builds.game, game))
			.all()
			.map((b) => [b.characterId, b]),
	);
	const inventory = new Map(
		db
			.select()
			.from(t.inventory)
			.where(and(eq(t.inventory.profileId, profileId), eq(t.inventory.game, game)))
			.all()
			.map((i) => [i.materialId, i.count]),
	);
	const materials = new Map<string, MaterialInfo>(
		db
			.select()
			.from(t.materials)
			.where(eq(t.materials.game, game))
			.all()
			.map((m) => [
				m.name,
				{ name: m.name, activity: m.activity, batteryPerRun: m.batteryPerRun, dropsPerRun: m.dropsPerRun },
			]),
	);
	// Denny is spent everywhere and farmed nowhere in particular: left out of the plan.
	const costs = goals.map(
		(g) =>
			builds.get(String((g.target as { id?: string }).id))?.materials.filter((m) => m.name !== 'Denny') ?? [],
	);
	const plan: FarmingPlan = farmingPlan(costs, inventory, materials);
	return { goals, costs, inventory, materials, plan };
}
