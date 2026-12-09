// Goals & Farming: your build goals, what they still need after your inventory, and the Battery plan.
// A goal's cost is the agent's full-build material list (level 60, skills, core) from the builds table.

import { getDb, t } from '@gp/db';
import { goalsPlan } from '@gp/server';
import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { characterIndex } from '#lib/server/cache.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const db = getDb();
	// Shared with the gacha-dailies stamina target (Phase 9B.7), so both read the same plan.
	const { goals, costs, inventory, materials, plan } = goalsPlan(db, locals.profileId, params.game);
	const needed = [...new Set(costs.flat().map((m) => m.name))].sort();
	return {
		title: 'Goals & Farming',
		goals: goals.map((g, i) => ({
			id: g.id,
			characterId: String((g.target as { id?: string }).id),
			dueAt: g.dueAt,
			cost: costs[i] ?? [],
		})),
		plan,
		inventory: needed.map((name) => ({
			name,
			count: inventory.get(name) ?? 0,
			estimate: !materials.has(name),
		})),
		chars: characterIndex(params.game),
		// 9B.8 (experiment): counts read from inventory screenshots, waiting for a person to confirm.
		proposals: db
			.select()
			.from(t.inventoryProposals)
			.where(
				and(
					eq(t.inventoryProposals.profileId, locals.profileId),
					eq(t.inventoryProposals.game, params.game),
					eq(t.inventoryProposals.status, 'proposed'),
				),
			)
			.all()
			.map((p) => ({ ...p, current: inventory.get(p.materialId) ?? 0 })),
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
	/** Confirm (writes the count to inventory) or reject OCR proposals; `id` = one, or all when "all". */
	proposals: async ({ request, locals, params }) => {
		const f = await request.formData();
		const decision = f.get('decision') === 'confirm' ? 'confirmed' : 'rejected';
		const db = getDb();
		const which = f.get('id') === 'all' ? undefined : Number(f.get('id'));
		const rows = db
			.select()
			.from(t.inventoryProposals)
			.where(
				and(
					eq(t.inventoryProposals.profileId, locals.profileId),
					eq(t.inventoryProposals.game, params.game),
					eq(t.inventoryProposals.status, 'proposed'),
					...(which ? [eq(t.inventoryProposals.id, which)] : []),
				),
			)
			.all();
		for (const p of rows) {
			db.update(t.inventoryProposals)
				.set({ status: decision })
				.where(eq(t.inventoryProposals.id, p.id))
				.run();
			if (decision !== 'confirmed') continue;
			const row = {
				profileId: locals.profileId,
				game: params.game,
				materialId: p.materialId,
				count: p.count,
				updatedAt: new Date().toISOString(),
			};
			db.insert(t.inventory)
				.values(row)
				.onConflictDoUpdate({
					target: [t.inventory.profileId, t.inventory.game, t.inventory.materialId],
					set: row,
				})
				.run();
		}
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
