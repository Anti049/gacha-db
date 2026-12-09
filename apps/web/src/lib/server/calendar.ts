// Calendar data shared by the page and the iCal feed: banners and events with readable titles.
import { getDb, t } from '@gp/db';
import { eq } from 'drizzle-orm';

export interface CalendarItem {
	id: string;
	kind: 'character' | 'weapon' | 'event';
	title: string;
	start: string | null;
	end: string;
	url?: string;
	/** Some of its data was entered by an admin (shown with a Manual tag). */
	manual?: boolean;
	/** Banner art (an admin upload until a source has art). */
	art?: string;
	/** Banners: the featured ids and whether it is a rerun (the Calendar page colours and tags bars by them). */
	featured?: string[];
	rerun?: boolean;
	/** Events: the currency reward and how sure it is (official / ocr / estimate). */
	reward?: { amount: number; confidence: string | null };
}

/** True when any field of the record came from a manual entry. */
const isManual = (p: { source: string; fieldSources?: Record<string, string> }) =>
	p.source.includes('manual-') || Object.values(p.fieldSources ?? {}).some((s) => s.startsWith('manual-'));

export function calendarItems(game: string): CalendarItem[] {
	const db = getDb();
	const names = new Map([
		...db
			.select({ id: t.characters.id, name: t.characters.name })
			.from(t.characters)
			.where(eq(t.characters.game, game))
			.all()
			.map((c) => [c.id, c.name] as const),
		...db
			.select({ id: t.weapons.id, name: t.weapons.name })
			.from(t.weapons)
			.where(eq(t.weapons.game, game))
			.all()
			.map((w) => [w.id, w.name] as const),
	]);
	const name = (id: string) => names.get(id) ?? id.replace(/^name:/, '');
	const banners = db
		.select()
		.from(t.banners)
		.where(eq(t.banners.game, game))
		.all()
		.map(
			(b): CalendarItem => ({
				id: `banner:${b.id}`,
				kind: b.kind === 'weapon' ? 'weapon' : 'character',
				title: `${b.featuredIds.map(name).join(', ')} (${b.channelName})`,
				start: b.startAt,
				end: b.endAt,
				...(b.provenance.url ? { url: b.provenance.url } : {}),
				...(isManual(b.provenance) ? { manual: true } : {}),
				...(b.artUrl ? { art: b.artUrl } : {}),
				featured: b.featuredIds,
				rerun: b.isRerun,
			}),
		);
	const events = db
		.select()
		.from(t.events)
		.where(eq(t.events.game, game))
		.all()
		.map(
			(e): CalendarItem => ({
				id: `event:${e.id}`,
				kind: 'event',
				title: e.name,
				start: e.startAt,
				end: e.endAt,
				...(e.provenance.url ? { url: e.provenance.url } : {}),
				...(isManual(e.provenance) ? { manual: true } : {}),
				...(e.currencyAmount
					? { reward: { amount: e.currencyAmount, confidence: e.currencyConfidence } }
					: {}),
			}),
		);
	return [...banners, ...events].sort((a, b) => (a.start ?? a.end).localeCompare(b.start ?? b.end));
}

/** iCal date-time in UTC: 20270112T195900Z. */
const icsDate = (iso: string) =>
	iso
		.replace(/[-:]/g, '')
		.replace(/\.\d+/, '')
		.replace(/\+00:?00$/, 'Z');
/** RFC 5545 text escaping. */
const esc = (s: string) =>
	s.replace(/\\/g, '\\\\').replace(/;/g, ';').replace(/,/g, '\\,').replace(/\n/g, '\\n');

/** A minimal .ics: one VEVENT per item. Items without a known start begin one day before they end. */
export function toIcs(items: CalendarItem[], calName: string): string {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Gacha Planner//EN',
		`X-WR-CALNAME:${esc(calName)}`,
	];
	const stamp = icsDate(new Date().toISOString());
	for (const it of items) {
		const start = it.start ?? new Date(Date.parse(it.end) - 86_400_000).toISOString();
		lines.push(
			'BEGIN:VEVENT',
			`UID:${esc(it.id)}@gacha-planner`,
			`DTSTAMP:${stamp}`,
			`DTSTART:${icsDate(new Date(start).toISOString())}`,
			`DTEND:${icsDate(new Date(it.end).toISOString())}`,
			`SUMMARY:${esc(it.title)}`,
		);
		if (it.url) lines.push(`URL:${it.url}`);
		lines.push('END:VEVENT');
	}
	lines.push('END:VCALENDAR');
	return `${lines.join('\r\n')}\r\n`;
}
