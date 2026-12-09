// One guide: a wiki guide shows the wiki page's sections with its credit; drafts, approved and written
// guides show their markdown. Admins approve a draft (it becomes APPROVED), edit, or delete it.

import { getDb, t } from '@gp/db';
import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { audit, requireAdmin } from '#lib/server/admin.ts';
import { characterIndex } from '#lib/server/cache.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const db = getDb();
	const g = db
		.select()
		.from(t.guides)
		.where(and(eq(t.guides.game, params.game), eq(t.guides.id, Number(params.id))))
		.get();
	if (!g) error(404, 'No such guide');
	// Wiki guides: the page named in subjects[0] (stored by the wiki job, with its URL for the credit).
	const wiki =
		g.status === 'wiki' && g.subjects[0]
			? (db
					.select()
					.from(t.wikiPages)
					.where(and(eq(t.wikiPages.game, params.game), eq(t.wikiPages.title, g.subjects[0])))
					.get() ??
				db
					.select()
					.from(t.wikiPages)
					.where(and(eq(t.wikiPages.game, params.game), eq(t.wikiPages.url, g.url ?? '')))
					.get() ??
				null)
			: null;
	const author = g.authorUserId
		? (db.select({ name: t.users.name }).from(t.users).where(eq(t.users.id, g.authorUserId)).get()?.name ??
			null)
		: null;
	return {
		title: g.title,
		g,
		wiki,
		author,
		chars: characterIndex(params.game),
		isAdmin: locals.user?.role === 'admin',
	};
};

export const actions: Actions = {
	approve: async ({ params, locals }) => {
		requireAdmin(locals.user);
		getDb()
			.update(t.guides)
			.set({ status: 'approved', updatedAt: new Date().toISOString() })
			.where(eq(t.guides.id, Number(params.id)))
			.run();
		audit(
			locals.user,
			'guide.approve',
			params.game,
			'guide',
			params.id,
			{ status: 'draft' },
			{ status: 'approved' },
		);
		return { ok: true };
	},
	save: async ({ params, locals, request }) => {
		requireAdmin(locals.user);
		const f = await request.formData();
		const title = String(f.get('title') ?? '')
			.trim()
			.slice(0, 140);
		const body = String(f.get('body') ?? '').slice(0, 20_000);
		if (!title || !body.trim()) return fail(400, { error: 'A guide needs a title and some text' });
		const g = getDb()
			.select()
			.from(t.guides)
			.where(eq(t.guides.id, Number(params.id)))
			.get();
		if (!g) return fail(404, { error: 'No such guide' });
		// Editing a draft approves it: an admin has now read and corrected it.
		getDb()
			.update(t.guides)
			.set({
				title,
				body,
				status: g.status === 'draft' ? 'approved' : g.status,
				updatedAt: new Date().toISOString(),
			})
			.where(eq(t.guides.id, Number(params.id)))
			.run();
		audit(
			locals.user,
			'guide.edit',
			params.game,
			'guide',
			params.id,
			{ title: g.title, body: g.body },
			{ title, body },
		);
		return { ok: true };
	},
	delete: async ({ params, locals }) => {
		requireAdmin(locals.user);
		const g = getDb()
			.select()
			.from(t.guides)
			.where(eq(t.guides.id, Number(params.id)))
			.get();
		getDb()
			.delete(t.guides)
			.where(eq(t.guides.id, Number(params.id)))
			.run();
		audit(locals.user, 'guide.delete', params.game, 'guide', params.id, g ?? null, null);
		redirect(303, '.');
	},
};
