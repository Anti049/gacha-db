// Goals & Farming: your build goals, what they still need after your inventory, and the Battery plan.
// A goal's cost is the agent's full-build material list (level 60, skills, core) from the builds table.

import { getDb, t } from '@gp/db';
import { farmingPlan, type MaterialInfo } from '@gp/engine';
import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { characterIndex } from '#lib/server/cache.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const db = getDb();
	const goals = db
		.select()
		.from(t.goals)
		.where(and(eq(t.goals.profileId, locals.profileId), eq(t.goals.game, params.game)))
		.all();
	const builds = new Map(
		db
			.select()
			.from(t.builds)
			.where(eq(t.builds.game, params.game))
			.all()
			.map((b) => [b.characterId, b]),
	);
	const inventory = new Map(
		db
			.select()
			.from(t.inventory)
			.where(and(eq(t.inventory.profileId, locals.profileId), eq(t.inventory.game, params.game)))
			.all()
			.map((i) => [i.materialId, i.count]),
	);
	const materials = new Map<string, MaterialInfo>(
		db
			.select()
			.from(t.materials)
			.where(eq(t.materials.game, params.game))
			.all()
			.map((m) => [
				m.name,
				{ name: m.name, activity: m.activity, batteryPerRun: m.batteryPerRun, dropsPerRun: m.dropsPerRun },
			]),
	);
	const costs = goals.map(
		(g) =>
			builds.get(String((g.target as { id?: string }).id))?.materials.filter((m) => m.name !== 'Denny') ?? [],
	);
	const needed = [...new Set(costs.flat().map((m) => m.name))].sort();
	return {
		title: 'Goals & Farming',
		goals: goals.map((g, i) => ({
			id: g.id,
			characterId: String((g.target as { id?: string }).id),
			dueAt: g.dueAt,
			cost: costs[i] ?? [],
		})),
		plan: farmingPlan(costs, inventory, materials),
		inventory: needed.map((name) => ({
			name,
			count: inventory.get(name) ?? 0,
			estimate: !materials.has(name),
		})),
		chars: characterIndex(params.game),
	};
};

export const actions: Actions = {
	add: async ({ request, locals, params }) => {
		const id = String((await request.formData()).get('id') ?? '');
		if (!id) return fail(400, { error: 'Pick an agent' });
		getDb()
			.insert(t.goals)
			.values({
				profileId: locals.profileId,
				game: params.game,
				target: { kind: 'character', id, level: 60 },
			})
			.run();
		return { ok: true };
	},
	remove: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		getDb()
			.delete(t.goals)
			.where(and(eq(t.goals.id, id), eq(t.goals.profileId, locals.profileId)))
			.run();
		return { ok: true };
	},
	inventory: async ({ request, locals, params }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '');
		const count = Number(f.get('count'));
		if (!name || !Number.isInteger(count) || count < 0)
			return fail(400, { error: 'Count is a whole number' });
		const row = {
			profileId: locals.profileId,
			game: params.game,
			materialId: name,
			count,
			updatedAt: new Date().toISOString(),
		};
		getDb()
			.insert(t.inventory)
			.values(row)
			.onConflictDoUpdate({
				target: [t.inventory.profileId, t.inventory.game, t.inventory.materialId],
				set: row,
			})
			.run();
		return { ok: true };
	},
};
