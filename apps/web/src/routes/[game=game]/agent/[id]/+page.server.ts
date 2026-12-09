// Agent page: everything the shared AgentPage shows (with the knowledge-hub tabs), or a 404 for an unknown id.

import type { GameId } from '@gp/core';
import { agentView } from '@gp/ui/data';
import { error } from '@sveltejs/kit';
import { agentHub } from '#lib/server/hub.ts';
import { serverReader } from '#lib/server/reader.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const v = await agentView(serverReader(locals.profileId, params.game as GameId), params.id);
	if (!v) error(404, 'No such agent');
	// Phase 9C: lore, voice lines, outfits, media, story, reviews and guides for the extra tabs.
	const best = v.teams.find((t) => !t.projected) ?? v.teams[0] ?? null;
	return {
		title: v.character.name,
		v,
		hub: agentHub(params.game, params.id, v.character.name, best?.ids ?? null),
	};
};
