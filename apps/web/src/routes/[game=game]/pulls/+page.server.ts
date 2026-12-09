// Pulls & Resources (mockup ZZZ-Pulls-Resources.dc.html): the shared view and the game's pity rules, plus
// the target's build materials against your inventory with a Battery estimate, your income sources (moved
// here from Settings), and which earning activities you have ticked off. Actions: pity override, income
// source on/off, and "done" ticks for the Earn it checklist.

import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { farmingPlan, ZZZ_RECURRING } from '@gp/engine';
import { ADAPTERS, goalsPlan } from '@gp/server';
import { pullsView } from '@gp/ui/data';
import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { aiOffReason } from '#lib/server/ai.ts';
import { readSettings, updateSettings } from '#lib/server/cache.ts';
import { serverReader } from '#lib/server/reader.ts';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const db = getDb();
	const reader = serverReader(locals.profileId, params.game as GameId);
	const v = await pullsView(reader);
	// The target: ?target=<agent id>, else the top pull priority on a banner, else the first agent banner.
	const agentBanners = v.banners.filter((b) => b.kind === 'character');
	const targetId =
		url.searchParams.get('target') ??
		v.priority.find((p) => p.banner)?.id ??
		agentBanners[0]?.featuredIds[0] ??
		null;
	const chars = await reader.characters();
	const weapons = await reader.weapons();
	const target = targetId ? (chars.find((c) => c.id === targetId) ?? null) : null;
	// Build her: the target's full-build materials against your inventory, and the Battery to farm the rest.
	const build = target
		? db
				.select()
				.from(t.builds)
				.where(and(eq(t.builds.game, params.game), eq(t.builds.characterId, target.id)))
				.get()
		: null;
	const { inventory, materials } = goalsPlan(db, locals.profileId, params.game);
	const mats = (build?.materials ?? []).map((m) => ({
		name: m.name,
		need: m.count,
		have: inventory.get(m.name) ?? 0,
		activity: materials.get(m.name)?.activity ?? null,
	}));
	const farm = mats.length
		? farmingPlan([build?.materials.filter((m) => m.name !== 'Denny') ?? []], inventory, materials)
		: null;
	const settings = readSettings(locals.profileId);
	return {
		title: 'Pulls & Resources',
		v,
		rules: (ADAPTERS[params.game] ?? ADAPTERS.zzz)?.pity ?? null,
		ai: aiOffReason() === null, // Phase 9.6: "Ask your roster" shows only when AI assist is on
		target: target
			? {
					id: target.id,
					name: target.name,
					iconUrl: target.iconUrl ?? null,
					attribute: target.attribute,
					banner: agentBanners.find((b) => b.featuredIds.includes(target.id)) ?? null,
					signature: weapons.find((w) => w.signatureFor === target.id)?.name ?? null,
				}
			: null,
		choices: agentBanners.flatMap((b) =>
			b.featuredIds.map((id) => ({ id, name: chars.find((c) => c.id === id)?.name ?? id })),
		),
		mats,
		farm: farm ? { battery: farm.totalBattery, days: farm.days } : null,
		recurring: ZZZ_RECURRING,
		income: ((settings.income as { enabled?: string[] } | undefined)?.enabled ??
			ZZZ_RECURRING.filter((r) => r.enabledByDefault).map((r) => r.id)) as string[],
		earned: ((settings.earned as string[] | undefined) ?? []) as string[],
	};
};

export const actions: Actions = {
	// Income sources on/off (was under Settings → Income); the engine reruns so plans use the new total.
	income: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		if (!ZZZ_RECURRING.some((r) => r.id === id)) return fail(400, { error: 'Unknown income source' });
		updateSettings(locals.profileId, (s) => {
			const cur = new Set(
				(s.income as { enabled?: string[] } | undefined)?.enabled ??
					ZZZ_RECURRING.filter((r) => r.enabledByDefault).map((r) => r.id),
			);
			if (cur.has(id)) cur.delete(id);
			else cur.add(id);
			s.income = { enabled: [...cur] };
		});
		await runJob('engine');
		return { ok: true };
	},
	// "Done" ticks on the Earn it checklist, keyed by the grant's label (kept for the last 200).
	earned: async ({ request, locals }) => {
		const label = String((await request.formData()).get('label') ?? '').slice(0, 200);
		if (!label) return fail(400, { error: 'Nothing to tick' });
		updateSettings(locals.profileId, (s) => {
			const cur = new Set((s.earned as string[] | undefined) ?? []);
			if (cur.has(label)) cur.delete(label);
			else cur.add(label);
			s.earned = [...cur].slice(-200);
		});
		return { ok: true };
	},
	pity: async ({ request, locals }) => {
		const f = await request.formData();
		const channel = String(f.get('channel'));
		const pity = Number(f.get('pity'));
		if (!['agent', 'weapon'].includes(channel) || !Number.isInteger(pity) || pity < 0 || pity > 89)
			return fail(400, { error: 'Pity is a whole number from 0 to 89' });
		const db = getDb();
		const profile = db.select().from(t.profiles).where(eq(t.profiles.id, locals.profileId)).get();
		const settings = { ...((profile?.settings ?? {}) as Record<string, unknown>) };
		settings.pity = {
			...((settings.pity as object) ?? {}),
			[channel]: { pity, guaranteed: f.get('guaranteed') === 'on' },
		};
		db.update(t.profiles).set({ settings }).where(eq(t.profiles.id, locals.profileId)).run();
		await runJob('engine');
		return { ok: true };
	},
};
