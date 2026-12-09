// Account jobs (Phase 4): everything that needs a signed-in HoYoLAB account. Each loops over the hoyolab
// accounts with status 'ok', opens their sealed cookies and calls the sidecar. Expired cookies flip the
// account to 'reauth' and emit account.reauth; other failures are logged per account and do not stop the rest.
import { type Db, t } from '@gp/db';
import { open } from '@gp/db/secrets';
import {
	type CalendarBanner,
	type CalendarEvent,
	call,
	GAME_OF_BIZ,
	type RosterAgent,
	SidecarError,
} from '@gp/sidecar';
import { and, eq } from 'drizzle-orm';
import { logError } from './log';
import { emit } from './store';

export type Account = typeof t.accounts.$inferSelect;
type Cookies = Record<string, string>;

const now = () => new Date().toISOString();

export function hoyolabAccounts(db: Db, game?: string): Account[] {
	return db
		.select()
		.from(t.accounts)
		.where(
			and(
				eq(t.accounts.provider, 'hoyolab'),
				eq(t.accounts.status, 'ok'),
				...(game ? [eq(t.accounts.game, game)] : []),
			),
		)
		.all();
}

/** Runs `fn` for every account with its cookies; handles expiry and keeps going on other errors. */
export async function forEachAccount<T>(
	db: Db,
	game: string | undefined,
	fn: (a: Account, cookies: Cookies) => Promise<T>,
) {
	const results: { account: number; ok: boolean; result?: T; error?: string }[] = [];
	for (const a of hoyolabAccounts(db, game)) {
		if (!a.secret) continue;
		try {
			const cookies = await open<Cookies>(a.secret);
			results.push({ account: a.id, ok: true, result: await fn(a, cookies) });
			db.update(t.accounts).set({ lastSyncAt: now() }).where(eq(t.accounts.id, a.id)).run();
		} catch (e) {
			if (e instanceof SidecarError && e.code === 'cookies_expired') {
				db.update(t.accounts).set({ status: 'reauth' }).where(eq(t.accounts.id, a.id)).run();
				emit(db, 'account.reauth', { accountId: a.id, profileId: a.profileId, game: a.game, uid: a.uid });
			}
			logError(`account ${a.id}`, e);
			results.push({ account: a.id, ok: false, error: e instanceof SidecarError ? e.code : String(e) });
		}
	}
	return results;
}

const body = (a: Account, cookies: Cookies) => ({ cookies, uid: a.uid ? Number(a.uid) : null });

function saveState(db: Db, accountId: number, kind: string, data: Record<string, unknown>) {
	db.insert(t.accountState)
		.values({ accountId, kind, data, fetchedAt: now() })
		.onConflictDoUpdate({
			target: [t.accountState.accountId, t.accountState.kind],
			set: { data, fetchedAt: now() },
		})
		.run();
}

/** roster: owned agents → roster rows; roster.changed when an agent is new or gains a Mindscape. */
export function rosterJob(db: Db) {
	return forEachAccount(db, 'zzz', async (a, cookies) => {
		const agents = await call<RosterAgent[]>('/zzz/roster', body(a, cookies), 180_000);
		const before = new Map(
			db
				.select()
				.from(t.roster)
				.where(and(eq(t.roster.profileId, a.profileId), eq(t.roster.game, 'zzz')))
				.all()
				.map((r) => [r.characterId, r]),
		);
		const changes: { characterId: string; from: number | null; to: number }[] = [];
		db.transaction((tx) => {
			for (const ag of agents) {
				const row = {
					profileId: a.profileId,
					game: 'zzz',
					characterId: ag.id,
					level: ag.level,
					rank: ag.rank,
					weaponId: ag.weapon?.id ?? null,
					weaponRank: ag.weapon?.refinement ?? null,
					gear: {
						weaponLevel: ag.weapon?.level ?? null,
						discs: ag.discs,
						skills: ag.skills,
						stats: ag.stats ?? [],
					},
					source: 'hoyolab',
					updatedAt: now(),
				};
				tx.insert(t.roster)
					.values(row)
					.onConflictDoUpdate({ target: [t.roster.profileId, t.roster.game, t.roster.characterId], set: row })
					.run();
				const old = before.get(ag.id);
				if (!old || (old.rank ?? 0) < ag.rank)
					changes.push({ characterId: ag.id, from: old ? (old.rank ?? 0) : null, to: ag.rank });
			}
		});
		if (changes.length) emit(db, 'roster.changed', { profileId: a.profileId, game: 'zzz', changes });
		return { agents: agents.length, changes: changes.length };
	});
}

/** notes: Battery, Engagement, Ridu Weekly; plus balances / pity and this month's income for the planner. */
export function notesJob(db: Db) {
	return forEachAccount(db, 'zzz', async (a, cookies) => {
		saveState(db, a.id, 'notes', await call('/zzz/notes', body(a, cookies)));
		saveState(db, a.id, 'gacha', await call('/zzz/gacha-info', body(a, cookies)));
		// Income is nice to have: a failure here should not fail the notes job.
		try {
			saveState(db, a.id, 'income', await call('/zzz/income', body(a, cookies)));
		} catch (e) {
			if (e instanceof SidecarError && e.code === 'cookies_expired') throw e;
		}
		return 'ok';
	});
}

/** endgame: your Shiyu Defense and Deadly Assault results (current and previous cycle). */
export function endgameJob(db: Db) {
	return forEachAccount(db, 'zzz', async (a, cookies) => {
		type Cycle = Record<string, unknown> & { start: string | null; end: string | null; detail?: unknown };
		const shiyu = await call<{ current: Cycle; previous: Cycle }>('/zzz/shiyu', body(a, cookies));
		const assault = await call<{ current: Cycle; previous: Cycle }>('/zzz/deadly-assault', body(a, cookies));
		let n = 0;
		for (const [mode, data, idKey] of [
			['shiyu', shiyu, 'scheduleId'],
			['deadly-assault', assault, 'id'],
		] as const) {
			for (const cycle of [data.current, data.previous]) {
				const { detail, ...summary } = cycle;
				const cycleId = String(cycle[idKey] ?? cycle.start ?? '');
				if (!cycleId) continue;
				const row = {
					accountId: a.id,
					game: 'zzz',
					mode,
					cycleId,
					startAt: cycle.start,
					endAt: cycle.end,
					summary,
					detail: detail ?? null,
					fetchedAt: now(),
				};
				db.insert(t.endgameRuns)
					.values(row)
					.onConflictDoUpdate({
						target: [t.endgameRuns.accountId, t.endgameRuns.mode, t.endgameRuns.cycleId],
						set: row,
					})
					.run();
				n++;
			}
		}
		return { cycles: n };
	});
}

/** The day in server time (America UTC−5 unless GP_SERVER_UTC_OFFSET says otherwise), for check-in rows. */
export const serverDay = (d = new Date()) =>
	new Date(d.getTime() + Number(process.env.GP_SERVER_UTC_OFFSET ?? -5) * 3600_000)
		.toISOString()
		.slice(0, 10);

/** checkin: claims the daily reward for each linked game; already claimed counts as done. */
export function checkinJob(db: Db) {
	return forEachAccount(db, undefined, async (a, cookies) => {
		// Settings → "Check in" off for this profile: leave the account alone.
		const settings = (db
			.select({ s: t.profiles.settings })
			.from(t.profiles)
			.where(eq(t.profiles.id, a.profileId))
			.get()?.s ?? {}) as { checkin?: boolean };
		if (settings.checkin === false) return 'skipped';
		const game = a.game ?? 'zzz';
		const day = serverDay();
		let result = 'claimed';
		let reward: string | null = null;
		try {
			const r = await call<{ status: string; reward: { name: string; amount: number } | null }>('/checkin', {
				...body(a, cookies),
				game,
			});
			result = r.status;
			reward = r.reward ? `${r.reward.name} ×${r.reward.amount}` : null;
		} catch (e) {
			if (!(e instanceof SidecarError) || e.code === 'cookies_expired') throw e;
			result = e.code; // captcha_required, rate_limited…
		}
		const ok = result === 'claimed' || result === 'already_claimed';
		const row = { profileId: a.profileId, game, day, result, reward };
		db.insert(t.checkins)
			.values(row)
			.onConflictDoUpdate({ target: [t.checkins.profileId, t.checkins.game, t.checkins.day], set: row })
			.run();
		emit(db, ok ? 'checkin.done' : 'checkin.failed', {
			profileId: a.profileId,
			accountId: a.id,
			game,
			day,
			result,
			reward,
		});
		return result;
	});
}

/** A profile setting (written on the Settings page); `fallback` when unset. */
function profileSetting(db: Db, profileId: number, key: string, fallback: boolean): boolean {
	const s = (db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get()?.settings ??
		{}) as Record<string, unknown>;
	return typeof s[key] === 'boolean' ? (s[key] as boolean) : fallback;
}

/** codes (extension): redeems every open code this account has not tried yet (unless auto-redeem is off). */
export function redeemJob(db: Db) {
	return forEachAccount(db, 'zzz', async (a, cookies) => {
		if (!profileSetting(db, a.profileId, 'autoRedeem', true))
			return { redeemed: 0, skipped: 'auto-redeem off' };
		const tried = new Set(
			db
				.select({ code: t.redeemed.code })
				.from(t.redeemed)
				.where(eq(t.redeemed.accountId, a.id))
				.all()
				.map((r) => r.code),
		);
		// Codes still live that this account has not tried.
		const live = db
			.select({ code: t.codes.code, expiredAt: t.codes.expiredAt })
			.from(t.codes)
			.where(eq(t.codes.game, 'zzz'))
			.all()
			.filter((c) => !c.expiredAt && !tried.has(c.code));
		if (!live.length) return { redeemed: 0 };
		const r = await call<{ results: { code: string; status: string; error?: string }[] }>(
			'/redeem',
			{ ...body(a, cookies), game: 'zzz', codes: live.map((c) => c.code) },
			60_000 + live.length * 15_000,
		);
		for (const x of r.results) {
			// A cooldown is not an answer: leave the code untried so the next run retries it.
			if (x.error === 'code_cooldown') continue;
			db.insert(t.redeemed)
				.values({ accountId: a.id, code: x.code, status: x.status, error: x.error ?? null, at: now() })
				.onConflictDoNothing()
				.run();
			if (x.status === 'redeemed')
				emit(db, 'code.redeemed', { profileId: a.profileId, accountId: a.id, code: x.code });
		}
		return { redeemed: r.results.filter((x) => x.status === 'redeemed').length };
	});
}

/** mimo: HoYoLAB Mimo tasks that need no in-game action, for profiles that turned it on. */
export function mimoJob(db: Db) {
	return forEachAccount(db, 'zzz', async (a, cookies) => {
		if (!profileSetting(db, a.profileId, 'mimo', false)) return 'off';
		const r = await call<{ finished: number[]; claimed: number[]; points: number }>(
			'/mimo',
			{ ...body(a, cookies), game: 'zzz' },
			120_000,
		);
		// Kept for the Today page's Traveling Mimo card: tasks finished today and the points balance.
		saveState(db, a.id, 'mimo', { finished: r.finished.length, claimed: r.claimed.length, points: r.points });
		return r;
	});
}

/** news (extension): the official calendar, read with any one account. Returns banner and event patches. */
export async function readCalendar(
	db: Db,
): Promise<{ banners: CalendarBanner[]; events: CalendarEvent[] } | undefined> {
	let out: { banners: CalendarBanner[]; events: CalendarEvent[] } | undefined;
	for (const r of await forEachAccount(db, 'zzz', (a, cookies) =>
		call<{ banners: CalendarBanner[]; events: CalendarEvent[] }>('/zzz/calendar', body(a, cookies)),
	)) {
		if (r.ok && r.result) {
			out = r.result;
			break;
		}
	}
	return out;
}

export { GAME_OF_BIZ };
