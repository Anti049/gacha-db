// Calendar: banners and events across the current and next version, announcements, the rerun predictor,
// and the profile's iCal subscription URL.

import { getDb, t } from '@gp/db';
import { desc, eq } from 'drizzle-orm';
import { readSettings } from '#lib/server/cache.ts';
import { calendarItems } from '#lib/server/calendar.ts';
import { PUBLIC_BASE_URL } from '$app/env/private';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const db = getDb();
	const items = calendarItems(params.game);
	const now = Date.now();
	// Rerun predictor: limited S-rank agents by how long ago their last banner in the data ended (banner
	// history only; no guesses from rumours). Agents with no banner in the data are listed last.
	const banners = db.select().from(t.banners).where(eq(t.banners.game, params.game)).all();
	const lastEnd = new Map<string, string>();
	for (const b of banners)
		for (const id of b.featuredIds) if ((lastEnd.get(id) ?? '') < b.endAt) lastEnd.set(id, b.endAt);
	const reruns = db
		.select({ id: t.characters.id, name: t.characters.name, rarity: t.characters.rarity })
		.from(t.characters)
		.where(eq(t.characters.game, params.game))
		.all()
		.filter((c) => c.rarity === 'S' && lastEnd.has(c.id) && Date.parse(lastEnd.get(c.id) ?? '') < now)
		.map((c) => ({ ...c, lastEnd: lastEnd.get(c.id) ?? '' }))
		.sort((a, b) => a.lastEnd.localeCompare(b.lastEnd));
	const token = (readSettings(locals.profileId).icalToken as string | undefined) ?? null;
	return {
		title: 'Calendar',
		items,
		from: new Date(now - 14 * 86_400_000).toISOString(),
		to: new Date(now + 42 * 86_400_000).toISOString(),
		announcements: db
			.select()
			.from(t.announcements)
			.where(eq(t.announcements.game, params.game))
			.orderBy(desc(t.announcements.postedAt))
			.limit(15)
			.all(),
		reruns,
		ical: token ? `${PUBLIC_BASE_URL}/api/ical/${token}.ics?game=${params.game}` : null,
	};
};
