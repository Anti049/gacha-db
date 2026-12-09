// The offline app (12B.7): the stored copy for this game as a GameReader, or the no-copy screen.
import type { GameId } from '@gp/core';
import { memoryStore, readCopy, sqlStore } from '@gp/offline';
import { redirect } from '@sveltejs/kit';
import { isTauri } from '@tauri-apps/api/core';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ params }) => {
	const store = isTauri() ? await sqlStore() : memoryStore();
	const copy = await readCopy(params.game as GameId, store);
	if (!copy) redirect(307, '/no-copy');
	return {
		reader: copy.reader,
		snapshot: copy.snapshot,
		base: `/offline/${params.game}`,
		meta: { version: copy.snapshot.version, syncedAt: copy.snapshot.syncedAt },
	};
};
