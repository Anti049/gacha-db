// Goals & Farming (mockup ZZZ-Goals-Farming.dc.html): your build goals with how much of each is in hand,
// one shopping list for all of them (need / have / short / where / Battery), what to spend today's
// Battery on, and when everything is farmed. "Have" counts are typed in here (HoYoLAB has no bag API).
// A goal's cost is the agent's full-build material list (level 60, skills, core) from the builds table.

import { getDb, t } from '@gp/db';
import { goalsPlan } from '@gp/server';
import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { characterIndex } from '#lib/server/cache.ts';
import { backWhenPlainPost } from '#lib/server/forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const db = getDb();
	// Shared with the gacha-dailies stamina target (Phase 9B.7), so both read the same plan.
	const { goals, costs, inventory, materials, plan } = goalsPlan(db, locals.profileId, params.game);
	const needed = [...new Set(costs.flat().map((m) => m.name))].sort();
	// Shopping list: every goal's materials combined, with what you hold and the Battery to farm the rest.
	const totals = new Map<string, number>();
	for (const m of costs.flat()) totals.set(m.name, (totals.get(m.name) ?? 0) + m.count);
	const shopping = [...totals].map(([name, need]) => {
		const have = inventory.get(name) ?? 0;
		const info = materials.get(name);
		const short = Math.max(0, need - have);
		return {
			name,
			need,
			have,
			short,
			where: info?.activity ?? null,
			battery:
				info && info.dropsPerRun > 0 && short > 0
					? Math.ceil(short / info.dropsPerRun) * info.batteryPerRun
					: null,
		};
	});
	shopping.sort((a, b) => (b.battery ?? -1) - (a.battery ?? -1) || a.name.localeCompare(b.name));
	// Owned agents (a goal's status) and today's Battery from the live notes.
	const owned = new Set(
		db
			.select({ id: t.roster.characterId })
			.from(t.roster)
			.where(and(eq(t.roster.profileId, locals.profileId), eq(t.roster.game, params.game)))
			.all()
			.map((r) => r.id),
	);
	const account = db
		.select({ id: t.accounts.id })
		.from(t.accounts)
		.where(and(eq(t.accounts.profileId, locals.profileId), eq(t.accounts.game, params.game)))
		.get();
	const notes = account
		? (db
				.select()
				.from(t.accountState)
				.where(and(eq(t.accountState.accountId, account.id), eq(t.accountState.kind, 'notes')))
				.get()?.data as { battery?: { current: number; max: number } } | undefined)
		: undefined;
	return {
		shopping,
		battery: notes?.battery ?? null,
		title: 'Goals & Farming',
		goals: goals.map((g, i) => ({
			id: g.id,
			characterId: String((g.target as { id?: string }).id),
			dueAt: g.dueAt,
			cost: costs[i] ?? [],
			owned: owned.has(String((g.target as { id?: string }).id)),
			// Share of the goal's materials in hand: the average over materials, so Dennies don't swamp it.
			inHand: (() => {
				const c = costs[i] ?? [];
				return c.length
					? c.reduce((s2, m) => s2 + Math.min(1, (inventory.get(m.name) ?? 0) / m.count), 0) / c.length
					: 1;
			})(),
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
	add: async ({ request, locals, params, url }) => {
		const id = String((await request.formData()).get('id') ?? '');
		if (!id) return fail(400, { error: 'Pick an agent' });
		getDb()
			.insert(t.goals)
			.values({
				profileId: locals.profileId,
				game: params.game,
				target: { kind: 'character', id, level: 60 },
				updatedAt: new Date().toISOString(),
			})
			.run();
		backWhenPlainPost(request, url);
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
