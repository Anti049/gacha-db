// The tray menu's lines (12B.6): per game, stamina, pulls on hand and today's check-in.
import { error, json } from '@sveltejs/kit';
import { traySummary } from '#lib/server/app-api.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	if (!locals.user) error(401, 'Sign in first');
	return json(traySummary(locals.profileId));
};
