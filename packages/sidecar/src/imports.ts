// Imports that start from the user rather than a schedule: linking HoYoLAB cookies to accounts, and
// reading the signal history from a pasted in-game link. The web app calls the same functions in Phase 6.
import { type Db, t } from '@gp/db';
import { emit } from '@gp/db/events';
import { seal } from '@gp/db/secrets';
import { and, eq, sql } from 'drizzle-orm';
import { call, GAME_OF_BIZ, type GameAccount, type Signal } from './client';

/** Cookie names HoYoLAB sign-in returns; anything else in the input is ignored. */
const COOKIE_KEYS = [
	'ltuid_v2',
	'ltoken_v2',
	'cookie_token_v2',
	'account_id_v2',
	'account_mid_v2',
	'ltmid_v2',
	'stoken',
];

/** Accepts the JSON from login_cli or a "name=value; name=value" cookie header copied from a browser. */
export function parseCookies(input: string): Record<string, string> {
	const text = input.trim();
	const pairs: Record<string, string> = text.startsWith('{')
		? (JSON.parse(text) as Record<string, string>)
		: Object.fromEntries(
				text
					.split(';')
					.map((p) => p.trim().split('='))
					.filter((kv) => kv.length >= 2)
					.map(([k, ...v]) => [k?.trim() ?? '', v.join('=').trim()]),
			);
	const cookies = Object.fromEntries(
		Object.entries(pairs)
			.filter(([k, v]) => COOKIE_KEYS.includes(k) && v)
			.map(([k, v]) => [k, String(v)]),
	);
	if (!cookies.ltuid_v2 || !(cookies.ltoken_v2 || cookies.stoken))
		throw new Error('Need at least ltuid_v2 and ltoken_v2 (or stoken)');
	return cookies;
}

/**
 * Links every game account on a HoYoLAB login to a profile: one accounts row per game we support, the
 * cookies sealed with APP_SECRET. Re-importing updates the cookies and sets the account back to 'ok'.
 */
export async function importHoyolab(db: Db, profileId: number, cookies: Record<string, string>) {
	const found = await call<GameAccount[]>('/accounts', { cookies });
	const secret = Buffer.from(await seal(cookies));
	const linked: { game: string; uid: string; nickname: string }[] = [];
	for (const acc of found) {
		const game = GAME_OF_BIZ[acc.game.split('_')[0] ?? ''];
		if (!game) continue;
		const uid = String(acc.uid);
		const values = {
			profileId,
			provider: 'hoyolab',
			game,
			uid,
			nickname: acc.nickname,
			server: acc.server,
			level: acc.level,
			secret,
			status: 'ok',
		};
		const existing = db
			.select({ id: t.accounts.id })
			.from(t.accounts)
			.where(and(eq(t.accounts.provider, 'hoyolab'), eq(t.accounts.game, game), eq(t.accounts.uid, uid)))
			.get();
		if (existing) db.update(t.accounts).set(values).where(eq(t.accounts.id, existing.id)).run();
		else db.insert(t.accounts).values(values).run();
		linked.push({ game, uid, nickname: acc.nickname });
	}
	return linked;
}

/**
 * Reads the signal history from a pasted in-game link (its authkey lasts about a day) and stores every pull
 * not seen before. Re-importing is safe: pulls are keyed by HoYoLAB's own id.
 */
export async function importGachaLog(db: Db, profileId: number, url: string, game = 'zzz') {
	// The newest stored pull per banner kind tells the sidecar where to stop reading.
	const latest = db
		.select({ bannerType: t.pulls.bannerType, gachaId: sql<string>`max(${t.pulls.gachaId})` })
		.from(t.pulls)
		.where(and(eq(t.pulls.profileId, profileId), eq(t.pulls.game, game)))
		.groupBy(t.pulls.bannerType)
		.all();
	const since = Object.fromEntries(latest.map((r) => [r.bannerType, r.gachaId]));
	const { pulls } = await call<{ pulls: Signal[] }>('/gacha-log', { url, since }, 300_000);
	let added = 0;
	db.transaction((tx) => {
		for (const p of pulls) {
			const r = tx
				.insert(t.pulls)
				.values({
					profileId,
					game,
					gachaId: p.gachaId,
					bannerType: p.bannerType,
					itemId: p.itemId,
					name: p.name,
					rarity: p.rarity,
					time: p.time,
				})
				.onConflictDoNothing()
				.returning({ id: t.pulls.gachaId })
				.all();
			added += r.length;
		}
	});
	if (added) emit(db, 'pulls.imported', { profileId, game, added });
	return { read: pulls.length, added };
}
