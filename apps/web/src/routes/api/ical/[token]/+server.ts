// iCal feed: GET /api/ical/<token>. The token is a random per-profile string from Settings, so the URL can
// be added to Google or Apple Calendar without exposing the rest of the app.

import { getDb, t } from '@gp/db';
import { error } from '@sveltejs/kit';
import { calendarItems, toIcs } from '#lib/server/calendar.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, url }) => {
	const token = params.token.replace(/\.ics$/, '');
	const profile = getDb()
		.select()
		.from(t.profiles)
		.all()
		.find((p) => (p.settings as { icalToken?: string }).icalToken === token && token.length >= 20);
	if (!profile) error(404, 'Unknown calendar');
	const game = url.searchParams.get('game') ?? 'zzz';
	return new Response(toIcs(calendarItems(game), `Gacha Planner · ${game.toUpperCase()}`), {
		headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'max-age=900' },
	});
};
