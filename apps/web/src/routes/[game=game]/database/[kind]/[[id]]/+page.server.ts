// Database: one kind of item, the selected one and the agents recommended for it.

import type { GameId } from '@gp/core';
import { type DatabaseKind, databaseView } from '@gp/ui/data';
import { error } from '@sveltejs/kit';
import { serverReader } from '#lib/server/reader.ts';
import type { PageServerLoad } from './$types';

const KINDS: DatabaseKind[] = ['weapons', 'discs', 'bangboo', 'materials'];
export const load: PageServerLoad = async ({ locals, params }) => {
	if (!KINDS.includes(params.kind as DatabaseKind)) error(404, 'Unknown kind');
	const v = await databaseView(
		serverReader(locals.profileId, params.game as GameId),
		params.kind as DatabaseKind,
		params.id ?? null,
	);
	return { title: v.selected ? `${v.selected.name} · Database` : 'Database', v };
};
