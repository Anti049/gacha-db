// The in-game banner and event calendar, read through the sidecar with any signed-in account. It is the
// most exact source for start/end times and rate-up A ranks, so it ranks first for those fields.

import { eventId } from '@gp/adapter-zzz';
import type { Banner, GameEvent, Patch, Source } from '@gp/core';
import { type Db, t } from '@gp/db';
import type { CalendarBanner, CalendarEvent } from '@gp/sidecar';
import { eq } from 'drizzle-orm';
import { readCalendar } from './accounts';

const prov = () => ({
	source: 'hoyolab-calendar',
	fetchedAt: new Date().toISOString(),
	confidence: 'official' as const,
});

/**
 * Calendar banners → patches for the banners the news already created (same version and featured S rank),
 * so the two sources merge into one row. A banner the news has not announced gets its own id.
 */
export function calendarBanners(
	cal: CalendarBanner[],
	existing: { id: string; version: string; featuredIds: string[] }[],
): Patch<Banner>[] {
	return cal
		.filter((b) => (b.kind === 'agent' || b.kind === 'weapon') && b.featured.length && b.end)
		.map((b) => {
			const match = existing.find((e) => e.version === b.version && e.featuredIds[0] === b.featured[0]);
			return {
				game: 'zzz' as const,
				id: match?.id ?? `${b.version}:cal:${b.featured[0]}`,
				...(match
					? {}
					: {
							channelName: `${b.kind === 'agent' ? 'Exclusive' : 'W-Engine'} Channel`,
							kind: b.kind === 'agent' ? 'character' : 'weapon',
							version: b.version,
						}),
				featuredIds: b.featured,
				featuredA: b.aRanks,
				startAt: b.start,
				endAt: b.end ?? '',
				isRerun: b.rerun,
				provenance: prov(),
			} as Patch<Banner>;
		});
}

/** Calendar events → patches keyed like the news and zzz-build ids, adding exact times. */
export function calendarEvents(cal: CalendarEvent[]): Patch<GameEvent>[] {
	return cal
		.filter((e) => e.end)
		.map((e) => ({
			game: 'zzz' as const,
			id: eventId(e.name),
			name: e.name,
			startAt: e.start,
			endAt: e.end ?? '',
			provenance: prov(),
		}));
}

/** Two sources sharing one sidecar call per run. Empty when no account is signed in. */
export function calendarSources(db: Db): { banners: Source<Banner>; events: Source<GameEvent> } {
	let once: ReturnType<typeof readCalendar> | undefined;
	const read = () => {
		once ??= readCalendar(db);
		return once;
	};
	return {
		banners: {
			id: 'hoyolab-calendar',
			cadence: '*/15 * * * *',
			async run() {
				const cal = await read();
				const existing = db
					.select({ id: t.banners.id, version: t.banners.version, featuredIds: t.banners.featuredIds })
					.from(t.banners)
					.where(eq(t.banners.game, 'zzz'))
					.all();
				return { records: cal ? calendarBanners(cal.banners, existing) : [], raw: [] };
			},
		},
		events: {
			id: 'hoyolab-calendar',
			cadence: '*/15 * * * *',
			async run() {
				const cal = await read();
				return { records: cal ? calendarEvents(cal.events) : [], raw: [] };
			},
		},
	};
}
