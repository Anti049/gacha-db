// Game layout data: which game, whether it has an adapter yet, and the link base for in-game links
// ('' on the game's own subdomain, '/<game>' with path URLs).

import type { GameId } from '@gp/core';
import { GAMES, gameFromHost } from '#lib/hosts.ts';
import { pendingCount } from '#lib/server/ai.ts';
import { serverReader } from '#lib/server/reader.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ params, url, locals }) => {
	const game = params.game as GameId;
	const info = GAMES.find((g) => g.id === game);
	// The mockups' meta line above every page title: game version and when the data last synced.
	const reader = info?.enabled ? serverReader(locals.profileId, game) : null;
	const meta = reader
		? { version: (await reader.version?.()) ?? null, syncedAt: await reader.syncedAt() }
		: null;
	return {
		meta,
		game,
		info,
		enabled: info?.enabled ?? false,
		base: gameFromHost(url.host) ? '' : `/${game}`,
		// Phase 9.4: proposals waiting for review, shown on the Team Builder rail icon (admins only).
		pendingRules: locals.user?.role === 'admin' ? pendingCount(game) : 0,
		// Knowledge-hub pages (Phase 9C) on the rail.
		extraPages: ['/activities', '/news', '/timeline', '/guides'] as string[],
	};
};
