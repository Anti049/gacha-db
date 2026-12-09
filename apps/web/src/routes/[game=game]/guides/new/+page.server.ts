// Write a guide (admins): category, label, title, the agents it is about, and markdown text. It is listed
// as YOURS on the Guides page and in those agents' How to play tab.

import { getDb, t } from '@gp/db';
import { fail, redirect } from '@sveltejs/kit';
import { audit, requireAdmin } from '#lib/server/admin.ts';
import { characterIndex } from '#lib/server/cache.ts';
import type { Actions, PageServerLoad } from './$types';

const CATS = ['basics', 'activities', 'agents', 'teams'];
const LABELS = ['SYSTEM', 'ROUTINE', 'ENDGAME', 'PERMANENT', 'HOW TO PLAY', 'REVIEW', 'ROTATION'];

export const load: PageServerLoad = ({ params, locals }) => {
	requireAdmin(locals.user);
	return { title: 'Write a guide', chars: characterIndex(params.game), cats: CATS, labels: LABELS };
};

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		requireAdmin(locals.user);
		const f = await request.formData();
		const category = String(f.get('category'));
		const label = String(f.get('label'));
		const title = String(f.get('title') ?? '')
			.trim()
			.slice(0, 140);
		const body = String(f.get('body') ?? '').slice(0, 20_000);
		const subjects = f.getAll('subjects').map(String).filter(Boolean).slice(0, 6);
		if (!CATS.includes(category) || !LABELS.includes(label))
			return fail(400, { error: 'Pick a category and a label' });
		if (!title || !body.trim()) return fail(400, { error: 'A guide needs a title and some text' });
		const now = new Date().toISOString();
		const row = getDb()
			.insert(t.guides)
			.values({
				game: params.game,
				category,
				label,
				title,
				status: 'yours',
				subjects,
				body,
				authorUserId: locals.user.id,
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: t.guides.id })
			.get();
		audit(locals.user, 'guide.create', params.game, 'guide', String(row.id), null, { title });
		redirect(303, `./${row.id}`);
	},
};
