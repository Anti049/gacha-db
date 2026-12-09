// A stored wiki page (factions, systems, terms, NPCs, game modes) shown in the app with its credit. Search
// results and the Database's lore tabs link here; the full page stays one click away on the wiki.

import { getDb, t } from '@gp/db';
import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const p = getDb()
		.select()
		.from(t.wikiPages)
		.where(and(eq(t.wikiPages.game, params.game), eq(t.wikiPages.title, params.title)))
		.get();
	if (!p) error(404, 'That page is not in the synced wiki data');
	return { title: p.title, p };
};
