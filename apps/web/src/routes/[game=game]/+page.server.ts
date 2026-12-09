// Dashboard: summaries from the shared view builder.

import type { GameId } from '@gp/core';
import { dashboardView } from '@gp/ui/data';
import { serverReader } from '#lib/server/reader.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => ({
	title: 'Dashboard',
	// ?pool=projected: best squads with the wishlist's planned agents (the mockup's "+ Wishlist").
	v: await dashboardView(
		serverReader(locals.profileId, params.game as GameId),
		url.searchParams.get('pool') === 'projected' ? 'projected' : 'owned',
	),
});
