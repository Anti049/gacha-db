// Team Builder: cached team lists, saved teams and Bangboo for the buddy slot; save / assign / delete.

import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { compareInvestments, type InvestmentOption } from '@gp/engine';
import { approvedInvestments, buildInput, currentPity } from '@gp/server';
import { teamView } from '@gp/ui/data';
import { fail } from '@sveltejs/kit';
import { and, eq, sql } from 'drizzle-orm';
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
		advice: pullAdvice(locals.profileId, params.game),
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
				updatedAt: new Date().toISOString(),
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
			// A new version (12C) so offline edits made before this one are detected.
			.set({
				assignedTo: value || null,
				version: sql`${t.savedTeams.version} + 1`,
				updatedAt: new Date().toISOString(),
			})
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

/**
 * Pull advice (Phase 9C): for every wanted agent, the options worth comparing — the agent itself (or its
 * next Mindscape when owned) and its signature W-Engine when it is not equipped — ranked by the engine's
 * gain per expected pull.
 */
function pullAdvice(profileId: number, game: string) {
	const db = getDb();
	const x = buildInput(db, profileId, game);
	const wanted = db
		.select({ id: t.wishlist.characterId })
		.from(t.wishlist)
		.where(and(eq(t.wishlist.profileId, profileId), eq(t.wishlist.game, game), eq(t.wishlist.wanted, true)))
		.all()
		.map((w) => w.id)
		.slice(0, 4);
	const sig = new Map(
		db
			.select({ id: t.weapons.id, name: t.weapons.name, for: t.weapons.signatureFor })
			.from(t.weapons)
			.where(eq(t.weapons.game, game))
			.all()
			.filter((w) => w.for)
			.map((w) => [w.for as string, w]),
	);
	const equipped = new Set(
		db
			.select({ w: t.roster.weaponId })
			.from(t.roster)
			.where(eq(t.roster.profileId, profileId))
			.all()
			.map((r) => r.w),
	);
	const name = (id: string) => x.characters.find((c) => c.id === id)?.name ?? id;
	const options: InvestmentOption[] = wanted.flatMap((id) => {
		const owned = x.owned.get(id);
		const s = sig.get(id);
		return [
			owned
				? { kind: 'mindscape' as const, id, label: `${name(id)} M${owned.rank + 1}` }
				: { kind: 'agent' as const, id, label: name(id) },
			...(s && !equipped.has(s.id)
				? [{ kind: 'weapon' as const, id, label: `${name(id)} signature W-Engine` }]
				: []),
		];
	});
	if (!options.length) return { asked: [] as string[], rows: [] };
	return {
		asked: wanted.map(name),
		rows: compareInvestments(
			options,
			x,
			currentPity(db, profileId, game),
			approvedInvestments(db, game),
		).slice(0, 5),
	};
}
