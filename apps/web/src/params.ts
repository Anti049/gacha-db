// Param matchers (Kit 3.5: one defineParams export). [game=game] accepts every known game id; games without
// an adapter render the "coming soon" page.
import { defineParams } from '@sveltejs/kit/params';
import { GAME_IDS } from '#lib/hosts.ts';

export const params = defineParams({
	game: (param) => (GAME_IDS.includes(param) ? param : undefined),
});
