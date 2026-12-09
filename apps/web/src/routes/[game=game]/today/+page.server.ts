// Today (mockup ZZZ-Today.dc.html): the live to-do list from HoYoLAB's real-time notes, the daily check-in
// for every HoYoverse game, the Inter-Knot membership, Traveling Mimo, codes, and events ending soon. Without
// live notes the list falls back to a manual checklist whose ticks are kept per day in the profile's settings.

import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { dailiesConfigured } from '@gp/server';
import { fail } from '@sveltejs/kit';
import { and, asc, desc, eq, gt, isNull, lte } from 'drizzle-orm';
import { readSettings, updateSettings } from '#lib/server/cache.ts';
import { isWebEvent } from '#lib/server/events.ts';
import { serverReader } from '#lib/server/reader.ts';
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
/** The HoYoverse games the daily check-in covers, in the mockup's order. */
const CHECKIN_GAMES = [
	{ id: 'zzz', name: 'Zenless Zone Zero', currency: 'Polychrome' },
	{ id: 'genshin', name: 'Genshin Impact', currency: 'Primogems' },
	{ id: 'hsr', name: 'Honkai: Star Rail', currency: 'Stellar Jade' },
];
const okResult = (r: string) => r === 'claimed' || r === 'already_claimed';

/** Today in server time (America, UTC−5, unless GP_SERVER_UTC_OFFSET says otherwise). */
const serverDay = () =>
	new Date(Date.now() + Number(process.env.GP_SERVER_UTC_OFFSET ?? -5) * 3600_000).toISOString().slice(0, 10);

export const load: PageServerLoad = async ({ locals, params }) => {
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
	const mimo = account
		? (db
				.select()
				.from(t.accountState)
				.where(and(eq(t.accountState.accountId, account.id), eq(t.accountState.kind, 'mimo')))
				.get() ?? null)
		: null;
	const redeemedAt = new Map(
		account
			? db
					.select()
					.from(t.redeemed)
					.where(eq(t.redeemed.accountId, account.id))
					.all()
					.map((r) => [r.code, r.at] as const)
			: [],
	);
	// Check-ins: every linked HoYoverse game's result today, and this game's streak of successful days.
	const linkedGames = new Set(
		db
			.select({ g: t.accounts.game })
			.from(t.accounts)
			.where(eq(t.accounts.profileId, locals.profileId))
			.all()
			.map((r) => r.g ?? 'zzz'),
	);
	const history = db
		.select()
		.from(t.checkins)
		.where(and(eq(t.checkins.profileId, locals.profileId), eq(t.checkins.game, params.game)))
		.orderBy(desc(t.checkins.day))
		.all();
	let streak = 0;
	for (const [i, h] of history.entries()) {
		// Days must run back from today (or yesterday, before today's run) without a gap.
		const want = new Date(
			Date.parse(`${day}T00:00:00Z`) - (i + (history[0]?.day === day ? 0 : 1)) * 86_400_000,
		)
			.toISOString()
			.slice(0, 10);
		if (h.day !== want || !okResult(h.result)) break;
		streak++;
	}
	const checkins = CHECKIN_GAMES.map((g) => {
		const row =
			db
				.select()
				.from(t.checkins)
				.where(
					and(eq(t.checkins.profileId, locals.profileId), eq(t.checkins.game, g.id), eq(t.checkins.day, day)),
				)
				.get() ?? null;
		return {
			...g,
			linked: linkedGames.has(g.id),
			result: row?.result ?? null,
			ok: row ? okResult(row.result) : false,
			reward: row?.reward ?? null,
		};
	});
	const reader = serverReader(locals.profileId, params.game as GameId);
	const settings = readSettings(locals.profileId) as {
		checkin?: boolean;
		autoRedeem?: boolean;
		mimo?: boolean;
	};
	const iso = new Date().toISOString();
	const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
	const ticks =
		(readSettings(locals.profileId).checklist as Record<string, string[]> | undefined)?.[day] ?? [];
	return {
		title: 'Today',
		day,
		version: (await reader.version?.()) ?? null,
		syncedAt: await reader.syncedAt(),
		checkins,
		streak,
		auto: {
			checkin: settings.checkin !== false,
			redeem: settings.autoRedeem !== false,
			mimo: settings.mimo === true,
		},
		mimo: (mimo?.data ?? null) as { finished: number; claimed: number; points: number } | null,
		notes: (notes?.data ?? null) as {
			battery?: { current: number; max: number; secondsToFull: number };
			engagement?: { current: number; max: number };
			ridusWeekly?: { current: number; max: number } | null;
			scratchCardDone?: boolean;
			videoStore?: string;
			bounty?: { current: number; max: number; secondsToReset: number } | null;
			membership?: { open: boolean; secondsLeft: number } | null;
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
			.map((c) => ({
				code: c.code,
				rewards: c.rewards,
				redeemed: redeemed.has(c.code),
				at: redeemedAt.get(c.code) ?? null,
			})),
		ending: db
			.select()
			.from(t.events)
			.where(and(eq(t.events.game, params.game), gt(t.events.endAt, iso), lte(t.events.endAt, soon)))
			.orderBy(asc(t.events.endAt))
			.all(),
		checklist: CHECKLIST.map((item) => ({ item, done: ticks.includes(item) })),
		// Phase 9D.5: HoYoLAB web events that pay currency stay here as "do it" items until you mark them done.
		webEvents: webEvents(params.game, locals.profileId),
		linked: !!account,
	};
};

function webEvents(game: string, profileId: number) {
	const done = new Set((readSettings(profileId).webEventsDone as string[] | undefined) ?? []);
	const iso = new Date().toISOString();
	return getDb()
		.select()
		.from(t.events)
		.where(and(eq(t.events.game, game), gt(t.events.endAt, iso)))
		.all()
		.filter(isWebEvent)
		.filter((e) => !done.has(e.id))
		.map((e) => ({
			id: e.id,
			name: e.name,
			endAt: e.endAt,
			amount: e.currencyAmount,
			url: e.provenance.url ?? null,
		}));
}

export const actions: Actions = {
	// A web event done: hidden from Today for good (ids of ended events are pruned with the next tick).
	webdone: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		if (!id) return fail(400, { error: 'Missing event' });
		updateSettings(locals.profileId, (s) => {
			s.webEventsDone = [...new Set([...((s.webEventsDone as string[] | undefined) ?? []), id])].slice(-50);
		});
		return { ok: true };
	},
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
