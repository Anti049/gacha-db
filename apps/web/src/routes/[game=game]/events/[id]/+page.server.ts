// Event guide (mockup ZZZ-Event-guide): how to unlock and finish an event, its stage notes, which rewards are
// worth your time given your goals, and the HoYoLAB web events running now.
import { error } from '@sveltejs/kit';
import { eventGuide, liveWebEvents } from '#lib/server/events.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const e = eventGuide(locals.profileId, params.game, params.id);
	if (!e) error(404, 'No such event');
	return { title: e.name, e, web: liveWebEvents(params.game, e.id), isAdmin: locals.user?.role === 'admin' };
};
