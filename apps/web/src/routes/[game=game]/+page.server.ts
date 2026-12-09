// Dashboard: summaries from the shared view builder.

import type { GameId } from '@gp/core';
import { dashboardView } from '@gp/ui/data';
import { serverReader } from '#lib/server/reader.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({
	title: 'Dashboard',
	v: await dashboardView(serverReader(locals.profileId, params.game as GameId)),
});
