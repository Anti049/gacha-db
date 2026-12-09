// Pulls & Resources (mockup ZZZ-Pulls-Resources.dc.html): the shared view and the game's pity rules, plus
// the target's build materials against your inventory with a Battery estimate, your income sources (moved
// here from Settings), and which earning activities you have ticked off. Actions: pity override, income
// source on/off, and "done" ticks for the Earn it checklist.

import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { ZZZ_RECURRING } from '@gp/engine';
import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { aiOffReason } from '#lib/server/ai.ts';
import { updateSettings } from '#lib/server/cache.ts';
import { pullsData } from '#lib/server/pulls.ts';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => ({
	title: 'Pulls & Resources',
	...(await pullsData(locals.profileId, params.game as GameId, url.searchParams.get('target'))),
	ai: aiOffReason() === null, // Phase 9.6: "Ask your roster" shows only when AI assist is on
});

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
