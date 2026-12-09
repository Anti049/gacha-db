// Agents: the roster view plus the wishlist toggle action (also posted to from the agent page).

import type { GameId } from '@gp/core';
import { rosterView } from '@gp/ui/data';
import { fail } from '@sveltejs/kit';
import { backWhenPlainPost } from '#lib/server/forms.ts';
import { serverReader } from '#lib/server/reader.ts';
import { toggleWish, type WishField } from '#lib/server/wishlist.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({
	title: 'Agents',
	...(await rosterView(serverReader(locals.profileId, params.game as GameId))),
});

const FIELDS: WishField[] = ['wanted', 'planned', 'withWeapon'];
export const actions: Actions = {
	wish: async ({ request, locals, params, url }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const field = String(form.get('field') ?? '') as WishField;
		if (!id || !FIELDS.includes(field)) return fail(400, { error: 'Unknown agent or field' });
		await toggleWish(locals.profileId, params.game, id, field);
		backWhenPlainPost(request, url);
		return { ok: true };
	},
};
