// Game layout data: which game, whether it has an adapter yet, and the link base for in-game links
// ('' on the game's own subdomain, '/<game>' with path URLs).

import type { GameId } from '@gp/core';
import { GAMES, gameFromHost } from '#lib/hosts.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ params, url }) => {
	const game = params.game as GameId;
	const info = GAMES.find((g) => g.id === game);
	return { game, info, enabled: info?.enabled ?? false, base: gameFromHost(url.host) ? '' : `/${game}` };
};
