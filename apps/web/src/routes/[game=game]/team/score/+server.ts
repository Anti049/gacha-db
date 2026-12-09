// Live score for the Team Builder's slots: GET ?ids=a,b,c → the engine's TeamScore with its breakdown.

import { getDb } from '@gp/db';
import { scoreTeam } from '@gp/engine';
import { buildInput } from '@gp/server';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url, locals, params }) => {
	const ids = (url.searchParams.get('ids') ?? '').split(',').filter(Boolean);
	if (ids.length !== 3 || new Set(ids).size !== 3) error(400, 'Pass three different agent ids');
	return json(scoreTeam(ids, buildInput(getDb(), locals.profileId, params.game)));
};
