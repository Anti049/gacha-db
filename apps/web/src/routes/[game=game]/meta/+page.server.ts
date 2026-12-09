// Meta & Patch: tier moves between the two latest snapshots, the most used teams, your own tier list,
// and beta rows (only when the profile opted into beta data).

import { cachedPatch } from '@gp/ai';
import { getDb, t } from '@gp/db';
import { fail } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';
import { requireAdmin } from '#lib/server/admin.ts';
import { aiOffReason } from '#lib/server/ai.ts';
import { characterIndex, readSettings, updateSettings } from '#lib/server/cache.ts';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const db = getDb();
	const tiers = db
		.select()
		.from(t.tiers)
		.where(eq(t.tiers.game, params.game))
		.orderBy(desc(t.tiers.asOf))
		.all();
	const dates = [...new Set(tiers.map((r) => r.asOf))];
	const [now, prev] = dates;
	const before = new Map(tiers.filter((r) => r.asOf === prev).map((r) => [r.characterId, r.tier]));
	const moves = prev
		? tiers
				.filter((r) => r.asOf === now && before.has(r.characterId) && before.get(r.characterId) !== r.tier)
				.map((r) => ({ id: r.characterId, from: before.get(r.characterId), to: r.tier }))
		: [];
	const usage = db
		.select()
		.from(t.teamUsage)
		.where(eq(t.teamUsage.game, params.game))
		.orderBy(desc(t.teamUsage.asOf), desc(t.teamUsage.appearance))
		.all();
	const settings = readSettings(locals.profileId);
	return {
		title: 'Meta & Patch',
		dates,
		moves,
		usage: usage.filter((u) => u.asOf === usage[0]?.asOf).slice(0, 20),
		myTiers: (settings.myTiers ?? {}) as Record<string, string>,
		beta: settings.beta === true,
		chars: characterIndex(params.game),
		// Phase 9.7: what the latest version means for this profile, when AI wrote it.
		ai: aiOffReason() === null,
		patch: cachedPatch(db, locals.profileId),
		isAdmin: locals.user?.role === 'admin',
	};
};

const TIERS = ['', 'T0', 'T0.5', 'T1', 'T1.5', 'T2', 'T3'];
export const actions: Actions = {
	/** Admins can ask for the patch impact again (e.g. after the notice was edited or AI was turned on). */
	patch: async ({ locals }) => {
		requireAdmin(locals.user);
		const r = await runJob('patch', true);
		return r.ok ? { ok: true } : fail(502, { error: r.status });
	},
	myTier: async ({ request, locals }) => {
		const f = await request.formData();
		const id = String(f.get('id') ?? '');
		const tier = String(f.get('tier') ?? '');
		if (!id || !TIERS.includes(tier)) return fail(400, { error: 'Unknown tier' });
		updateSettings(locals.profileId, (s) => {
			const mine = { ...((s.myTiers as Record<string, string>) ?? {}) };
			if (tier) mine[id] = tier;
			else delete mine[id];
			s.myTiers = mine;
		});
		return { ok: true };
	},
};
