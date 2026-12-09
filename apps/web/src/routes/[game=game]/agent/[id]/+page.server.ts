// Agent page: everything the shared AgentPage shows, or a 404 for an unknown id.

import type { GameId } from '@gp/core';
import { agentView } from '@gp/ui/data';
import { error } from '@sveltejs/kit';
import { serverReader } from '#lib/server/reader.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const v = await agentView(serverReader(locals.profileId, params.game as GameId), params.id);
	if (!v) error(404, 'No such agent');
	return { title: v.character.name, v };
};
