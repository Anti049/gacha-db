// Team Builder: cached team lists, saved teams and Bangboo for the buddy slot; save / assign / delete.

import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { teamView } from '@gp/ui/data';
import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { aiOffReason, decide, lastDecision, reviewQueue, undoLast } from '#lib/server/ai.ts';
import { serverReader } from '#lib/server/reader.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const db = getDb();
	const pool = url.searchParams.get('pool') === 'projected' ? 'projected' : 'owned';
	return {
		title: 'Team Builder',
		v: await teamView(serverReader(locals.profileId, params.game as GameId), pool),
		saved: db
			.select()
			.from(t.savedTeams)
			.where(and(eq(t.savedTeams.profileId, locals.profileId), eq(t.savedTeams.game, params.game)))
			.all(),
		bangboo: db
			.select({ id: t.catalog.id, name: t.catalog.name })
			.from(t.catalog)
			.where(and(eq(t.catalog.game, params.game), eq(t.catalog.kind, 'bangboo')))
			.all()
			.sort((a, b) => a.name.localeCompare(b.name)),
		initial: (url.searchParams.get('ids') ?? '').split(',').filter(Boolean),
		// Phase 9: AI panels show only when AI is on; the review queue only for admins.
		ai: aiOffReason() === null,
		review:
			locals.user?.role === 'admin'
				? { proposals: reviewQueue(params.game), last: lastDecision(params.game) }
				: null,
	};
};

/** Only the profile's own saved teams can be changed. */
const mine = (profileId: number, id: number) =>
	and(eq(t.savedTeams.id, id), eq(t.savedTeams.profileId, profileId));
const ASSIGN = /^(shiyu:[AB]|assault:[123])?$/;

export const actions: Actions = {
	save: async ({ request, locals, params }) => {
		const f = await request.formData();
		const members = String(f.get('members') ?? '')
			.split(',')
			.filter(Boolean);
		if (members.length !== 3) return fail(400, { error: 'A team needs three agents' });
		getDb()
			.insert(t.savedTeams)
			.values({
				profileId: locals.profileId,
				game: params.game,
				members,
				buddy: String(f.get('buddy') ?? '') || null,
				score: Number(f.get('score')) || null,
				// The mockup's "Assign to" sits beside Save team, so a new team can be assigned in the same step.
				assignedTo: ASSIGN.test(String(f.get('assignedTo') ?? ''))
					? String(f.get('assignedTo') ?? '') || null
					: null,
			})
			.run();
		return { ok: true };
	},
	assign: async ({ request, locals }) => {
		const f = await request.formData();
		const value = String(f.get('assignedTo') ?? '');
		if (!ASSIGN.test(value)) return fail(400, { error: 'Unknown assignment' });
		getDb()
			.update(t.savedTeams)
			.set({ assignedTo: value || null })
			.where(mine(locals.profileId, Number(f.get('id'))))
			.run();
		return { ok: true };
	},
	// Rule review (Phase 9.4): admin only; decide() and undoLast() check the role again.
	approveRule: async ({ request, locals }) => {
		const f = await request.formData();
		const points = f.get('points');
		const why = f.get('why');
		const ok = decide(locals.user, Number(f.get('id')), 'approved', {
			...(points !== null && points !== '' ? { points: Number(points) } : {}),
			...(typeof why === 'string' ? { why } : {}),
		});
		return ok ? { ok: true } : fail(404, { error: 'That proposal was already decided' });
	},
	rejectRule: async ({ request, locals }) => {
		const ok = decide(locals.user, Number((await request.formData()).get('id')), 'rejected');
		return ok ? { ok: true } : fail(404, { error: 'That proposal was already decided' });
	},
	undoRule: async ({ locals, params }) => {
		undoLast(locals.user, params.game);
		return { ok: true };
	},
	delete: async ({ request, locals }) => {
		const f = await request.formData();
		getDb()
			.delete(t.savedTeams)
			.where(mine(locals.profileId, Number(f.get('id'))))
			.run();
		return { ok: true };
	},
};
