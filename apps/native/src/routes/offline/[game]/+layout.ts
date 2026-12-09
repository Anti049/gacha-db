// The offline app (12B.7): the stored copy for this game as a GameReader, or the no-copy screen. With 12C,
// also what hasn't been sent yet (for the "not sent yet" marks) and how many changes need a decision.
import type { GameId } from '@gp/core';
import { pendingKeys, readCopy, rejectedChanges } from '@gp/offline';
import { redirect } from '@sveltejs/kit';
import { getStore } from '#lib/edits.ts';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ params }) => {
	const store = await getStore();
	const copy = await readCopy(params.game as GameId, store);
	if (!copy) redirect(307, '/no-copy');
	return {
		pending: await pendingKeys(store, params.game as GameId),
		rejected: (await rejectedChanges(store)).length,
		reader: copy.reader,
		snapshot: copy.snapshot,
		base: `/offline/${params.game}`,
		meta: { version: copy.snapshot.version, syncedAt: copy.snapshot.syncedAt },
	};
};
