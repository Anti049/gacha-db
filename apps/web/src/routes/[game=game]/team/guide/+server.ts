// The Team Builder's guide panels (Phase 9C): GET ?ids=a,b,c → the rotation guide for exactly that team
// (approved first, else the AI draft) and each member's "How to play" guide.

import { error, json } from '@sveltejs/kit';
import { guidesAbout } from '#lib/server/hub.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url, params }) => {
	const ids = (url.searchParams.get('ids') ?? '').split(',').filter(Boolean);
	if (ids.length !== 3 || new Set(ids).size !== 3) error(400, 'Pass three different agent ids');
	const rotation = guidesAbout(params.game, ids, 'teams')[0] ?? null;
	const howto = Object.fromEntries(
		ids.map((id) => [
			id,
			guidesAbout(params.game, [id], 'agents').find((g) => g.status !== 'external') ?? null,
		]),
	);
	return json({ rotation, howto });
};
