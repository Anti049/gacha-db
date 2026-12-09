// Pulls & Resources: the shared view, the game's pity rules, and the pity override action.

import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { ADAPTERS } from '@gp/server';
import { pullsView } from '@gp/ui/data';
import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { aiOffReason } from '#lib/server/ai.ts';
import { serverReader } from '#lib/server/reader.ts';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({
	title: 'Pulls & Resources',
	v: await pullsView(serverReader(locals.profileId, params.game as GameId)),
	rules: (ADAPTERS[params.game] ?? ADAPTERS.zzz)?.pity ?? null,
	ai: aiOffReason() === null, // Phase 9.6: "Ask your roster" shows only when AI assist is on
});

export const actions: Actions = {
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
