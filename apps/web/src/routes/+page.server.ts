// The hub: one card per game, today's check-ins and the latest alerts.
import { getDb, t } from '@gp/db';
import { desc, eq, inArray } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

const ALERT_TYPES = [
	'character.announced',
	'banner.live',
	'banner.ending',
	'code.new',
	'checkin.failed',
	'account.reauth',
	'event.ending',
];

export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const day = new Date(Date.now() + Number(process.env.GP_SERVER_UTC_OFFSET ?? -5) * 3600_000)
		.toISOString()
		.slice(0, 10);
	return {
		checkins: db
			.select()
			.from(t.checkins)
			.where(eq(t.checkins.profileId, locals.profileId))
			.all()
			.filter((c) => c.day === day),
		alerts: db
			.select()
			.from(t.domainEvents)
			.where(inArray(t.domainEvents.type, ALERT_TYPES))
			.orderBy(desc(t.domainEvents.id))
			.limit(12)
			.all(),
		counts: Object.fromEntries(
			db
				.select({ game: t.roster.game })
				.from(t.roster)
				.where(eq(t.roster.profileId, locals.profileId))
				.all()
				.reduce((m, r) => m.set(r.game, (m.get(r.game) ?? 0) + 1), new Map<string, number>()),
		),
	};
};
