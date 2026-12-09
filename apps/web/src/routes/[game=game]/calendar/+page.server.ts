// Calendar (mockup ZZZ-Calendar.dc.html): banners and events on one timeline with today and the endgame
// resets, the rerun predictor (from gaps between each limited agent's past runs), the iCal feed, and the
// latest announcements.

import { getDb, t } from '@gp/db';
import { and, desc, eq } from 'drizzle-orm';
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
	const runs = new Map<string, { start: number; end: number }[]>();
	for (const b of banners.filter((x) => x.kind !== 'weapon'))
		for (const id of b.featuredIds)
			runs.set(id, [
				...(runs.get(id) ?? []),
				{ start: Date.parse(b.startAt ?? b.endAt), end: Date.parse(b.endAt) },
			]);
	// The usual gap between an agent's runs (end of one to start of the next), across every agent with two or
	// more runs; it stands in for agents with one run so far, and the window widens to show it is a guess.
	const gaps: number[] = [];
	for (const r of runs.values()) {
		const s = [...r].sort((a, b) => a.start - b.start);
		for (let i = 1; i < s.length; i++) gaps.push((s[i]?.start ?? 0) - (s[i - 1]?.end ?? 0));
	}
	const typical = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
	const chars = db
		.select({
			id: t.characters.id,
			name: t.characters.name,
			rarity: t.characters.rarity,
			role: t.characters.role,
			attribute: t.characters.attribute,
		})
		.from(t.characters)
		.where(eq(t.characters.game, params.game))
		.all();
	const reruns = chars
		.filter((c) => c.rarity === 'S' && runs.has(c.id))
		.map((c) => {
			const r = [...(runs.get(c.id) ?? [])].sort((a, b) => a.start - b.start);
			const last = r[r.length - 1] as { start: number; end: number };
			const own = r.slice(1).map((x, i) => x.start - (r[i]?.end ?? 0));
			const gap = own.length ? own.reduce((a, b) => a + b, 0) / own.length : typical;
			const spread = own.length ? 30 * 86_400_000 : 45 * 86_400_000;
			return {
				...c,
				lastEnd: new Date(last.end).toISOString(),
				runs: r.length,
				window: gap
					? {
							from: new Date(last.end + gap - spread).toISOString(),
							to: new Date(last.end + gap + spread).toISOString(),
						}
					: null,
			};
		})
		.filter((c) => Date.parse(c.lastEnd) < now)
		.sort((a, b) => a.lastEnd.localeCompare(b.lastEnd));
	// Endgame reset lines: the current Shiyu Defense cycle's end, then every 14 days.
	const shiyuEnd =
		db
			.select({ endAt: t.endgameRuns.endAt })
			.from(t.endgameRuns)
			.where(eq(t.endgameRuns.mode, 'shiyu'))
			.orderBy(desc(t.endgameRuns.startAt))
			.get()?.endAt ?? null;
	const wanted = new Set(
		db
			.select({ id: t.wishlist.characterId, wanted: t.wishlist.wanted })
			.from(t.wishlist)
			.where(and(eq(t.wishlist.profileId, locals.profileId), eq(t.wishlist.game, params.game)))
			.all()
			.filter((w) => w.wanted)
			.map((w) => w.id),
	);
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
		reruns: reruns.slice(0, 8),
		shiyuEnd,
		wanted: [...wanted],
		attrs: Object.fromEntries(chars.map((c) => [c.id, c.attribute])),
		names: Object.fromEntries(chars.map((c) => [c.id, c.name])),
		ical: token ? `${PUBLIC_BASE_URL}/api/ical/${token}.ics?game=${params.game}` : null,
	};
};
