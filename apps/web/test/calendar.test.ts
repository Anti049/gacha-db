// The iCal writer: valid line endings, escaping, and a start for items announced "after the update".
import { expect, test } from 'bun:test';
import { toIcs } from '../src/lib/server/calendar.ts';

test('writes one VEVENT per item with escaped text', () => {
	const ics = toIcs(
		[
			{
				id: 'banner:3.4:X',
				kind: 'character',
				title: 'Sunbringer, again; really',
				start: null,
				end: '2027-01-12T19:59:00.000Z',
			},
		],
		'Test',
	);
	expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
	expect(ics).toContain('SUMMARY:Sunbringer\\, again; really\r\n');
	expect(ics).toContain('DTEND:20270112T195900Z');
	expect(ics).toContain('DTSTART:20270111T195900Z');
	expect(ics.trim().endsWith('END:VCALENDAR')).toBe(true);
});
