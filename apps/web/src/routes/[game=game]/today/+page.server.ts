// Today: real-time notes, today's check-in, codes (and whether each was redeemed), events ending soon,
// and a checklist whose ticks are kept per day in the profile's settings.

import { getDb, t } from '@gp/db';
import { dailiesConfigured } from '@gp/server';
import { fail } from '@sveltejs/kit';
import { and, asc, desc, eq, gt, isNull, lte } from 'drizzle-orm';
import { readSettings, updateSettings } from '#lib/server/cache.ts';
import type { Actions, PageServerLoad } from './$types';

/** This game's most recent in-game dailies result, with its run's time, or null. */
function latestDailies(game: string) {
	const row = getDb()
		.select({ g: t.automationGameResults, run: t.automationRuns })
		.from(t.automationGameResults)
		.innerJoin(t.automationRuns, eq(t.automationRuns.id, t.automationGameResults.runId))
		.where(eq(t.automationGameResults.game, game))
		.orderBy(desc(t.automationRuns.startedAt))
		.get();
	if (row)
		return {
			result: row.g.result,
			durationS: row.g.durationS,
			error: row.g.error,
			at: row.g.finishedAt ?? row.run.startedAt,
		};
	return dailiesConfigured() ? { result: 'none' as const, durationS: null, error: null, at: null } : null;
}

/** The default daily checklist for ZZZ. */
const CHECKLIST = [
	'Daily activity 400/400',
	'Spend Battery Charge',
	'Scratch card',
	'Video store revenue',
	'Coffee at Coff Cafe',
	'Ridu Weekly progress',
];
/** Today in server time (America, UTC−5, unless GP_SERVER_UTC_OFFSET says otherwise). */
const serverDay = () =>
	new Date(Date.now() + Number(process.env.GP_SERVER_UTC_OFFSET ?? -5) * 3600_000).toISOString().slice(0, 10);

export const load: PageServerLoad = ({ locals, params }) => {
	const db = getDb();
	const day = serverDay();
	const account = db
		.select()
		.from(t.accounts)
		.where(and(eq(t.accounts.profileId, locals.profileId), eq(t.accounts.game, params.game)))
		.get();
	const notes = account
		? (db
				.select()
				.from(t.accountState)
				.where(and(eq(t.accountState.accountId, account.id), eq(t.accountState.kind, 'notes')))
				.get() ?? null)
		: null;
	const redeemed = new Set(
		account
			? db
					.select({ code: t.redeemed.code })
					.from(t.redeemed)
					.where(eq(t.redeemed.accountId, account.id))
					.all()
					.map((r) => r.code)
			: [],
	);
	const iso = new Date().toISOString();
	const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
	const ticks =
		(readSettings(locals.profileId).checklist as Record<string, string[]> | undefined)?.[day] ?? [];
	return {
		title: 'Today',
		day,
		notes: (notes?.data ?? null) as {
			battery?: { current: number; max: number; secondsToFull: number };
			engagement?: { current: number; max: number };
			ridusWeekly?: { current: number; max: number } | null;
			scratchCardDone?: boolean;
			videoStore?: string;
		} | null,
		notesAt: notes?.fetchedAt ?? null,
		checkin:
			db
				.select()
				.from(t.checkins)
				.where(
					and(
						eq(t.checkins.profileId, locals.profileId),
						eq(t.checkins.game, params.game),
						eq(t.checkins.day, day),
					),
				)
				.get() ?? null,
		// Phase 9B.5: the latest gacha-dailies result for this game (shown next to the check-in).
		dailies: latestDailies(params.game),
		codes: db
			.select()
			.from(t.codes)
			.where(and(eq(t.codes.game, params.game), isNull(t.codes.expiredAt)))
			.orderBy(desc(t.codes.firstSeen))
			.all()
			.map((c) => ({ code: c.code, rewards: c.rewards, redeemed: redeemed.has(c.code) })),
		ending: db
			.select()
			.from(t.events)
			.where(and(eq(t.events.game, params.game), gt(t.events.endAt, iso), lte(t.events.endAt, soon)))
			.orderBy(asc(t.events.endAt))
			.all(),
		checklist: CHECKLIST.map((item) => ({ item, done: ticks.includes(item) })),
		linked: !!account,
	};
};

export const actions: Actions = {
	tick: async ({ request, locals }) => {
		const item = String((await request.formData()).get('item') ?? '');
		if (!CHECKLIST.includes(item)) return fail(400, { error: 'Unknown item' });
		const day = serverDay();
		updateSettings(locals.profileId, (s) => {
			// Keep only today's ticks: yesterday's list resets itself.
			const today = new Set((s.checklist as Record<string, string[]> | undefined)?.[day] ?? []);
			if (today.has(item)) today.delete(item);
			else today.add(item);
			s.checklist = { [day]: [...today] };
		});
		return { ok: true };
	},
};
