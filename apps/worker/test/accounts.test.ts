// Phase 4 TypeScript side: cookie sealing, import, account jobs and the calendar merge, against a stand-in
// sidecar served by Bun (the real one has its own pytest suite).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { open, resetSecretKey, seal } from '@gp/db/secrets';
import { checkinJob, redeemJob, rosterJob } from '../src/accounts';
import { calendarBanners } from '../src/calendar';
import { importHoyolab, parseCookies } from '../src/imports';

process.env.APP_SECRET = Buffer.from(new Uint8Array(32).fill(7)).toString('base64');
resetSecretKey();

/** What the stand-in sidecar answers; tests change it per case. */
const replies: Record<string, (body: Record<string, unknown>) => { status?: number; json: unknown }> = {};
const calls: string[] = [];
let server: ReturnType<typeof Bun.serve>;
beforeAll(() => {
	server = Bun.serve({
		port: 0,
		async fetch(req) {
			const path = new URL(req.url).pathname;
			calls.push(path);
			if (req.headers.get('authorization') !== 'Bearer side-token') return new Response('', { status: 401 });
			const reply = replies[path]?.((await req.json()) as Record<string, unknown>) ?? {
				status: 404,
				json: { error: 'upstream_error', detail: 'no route' },
			};
			return Response.json(reply.json, { status: reply.status ?? 200 });
		},
	});
	process.env.SIDECAR_URL = `http://localhost:${server.port}`;
	process.env.SIDECAR_TOKEN = 'side-token';
});
afterAll(() => server.stop());

const COOKIES = { ltuid_v2: '1', ltoken_v2: 'secret-ltoken' };
async function linked() {
	const db = openDb(':memory:');
	migrateDb(db);
	db.insert(t.profiles).values({ name: 'Me', settings: {} }).run();
	replies['/accounts'] = () => ({
		json: [
			{
				game: 'nap_global',
				uid: 1300000001,
				server: 'prod_gf_us',
				serverName: 'America',
				nickname: 'Proxy',
				level: 60,
			},
			{ game: 'bh3_global', uid: 5, server: 'x', serverName: 'x', nickname: 'unsupported', level: 1 },
		],
	});
	await importHoyolab(db, 1, COOKIES);
	return db;
}

test('seal / open round-trips and refuses tampered data', async () => {
	const blob = await seal(COOKIES);
	expect(new TextDecoder().decode(blob)).not.toContain('secret-ltoken');
	expect(await open(blob)).toEqual(COOKIES);
	blob[20] = (blob[20] ?? 0) ^ 1;
	await expect(open(blob)).rejects.toThrow();
});

test('parseCookies accepts JSON or a cookie header and keeps only HoYoLAB cookies', () => {
	expect(parseCookies('{"ltuid_v2":"1","ltoken_v2":"x","other":"y"}')).toEqual({
		ltuid_v2: '1',
		ltoken_v2: 'x',
	});
	expect(parseCookies('ltuid_v2=1; ltoken_v2=v2_abc=; mi18nLang=en-us')).toEqual({
		ltuid_v2: '1',
		ltoken_v2: 'v2_abc=',
	});
	expect(() => parseCookies('{"foo":"bar"}')).toThrow();
});

describe('accounts', () => {
	test('import links supported games with sealed cookies; re-import updates', async () => {
		const db = await linked();
		const rows = db.select().from(t.accounts).all();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			provider: 'hoyolab',
			game: 'zzz',
			uid: '1300000001',
			nickname: 'Proxy',
			status: 'ok',
		});
		expect(Buffer.from(rows[0]?.secret ?? []).toString()).not.toContain('secret-ltoken');
		await importHoyolab(db, 1, COOKIES);
		expect(db.select().from(t.accounts).all()).toHaveLength(1);
	});

	test('roster writes rows and reports new agents and Mindscape gains', async () => {
		const db = await linked();
		const agent = (rank: number) => ({
			id: '1661',
			name: 'Robin',
			level: 60,
			rank,
			weapon: { id: '14166', name: 'W', level: 60, refinement: 1, rarity: 'S' },
			discs: [],
			skills: [],
		});
		replies['/zzz/roster'] = () => ({ json: [agent(0)] });
		await rosterJob(db);
		expect(db.select().from(t.roster).get()).toMatchObject({
			characterId: '1661',
			rank: 0,
			weaponId: '14166',
			source: 'hoyolab',
		});
		await rosterJob(db); // unchanged: no new event
		replies['/zzz/roster'] = () => ({ json: [agent(1)] });
		await rosterJob(db);
		const events = db
			.select()
			.from(t.domainEvents)
			.all()
			.filter((e) => e.type === 'roster.changed');
		expect(events.map((e) => (e.payload as { changes: { to: number }[] }).changes[0]?.to)).toEqual([0, 1]);
	});

	test('expired cookies flip the account to reauth', async () => {
		const db = await linked();
		replies['/zzz/roster'] = () => ({
			status: 422,
			json: { error: 'cookies_expired', detail: 'Please login' },
		});
		const r = await rosterJob(db);
		expect(r[0]).toMatchObject({ ok: false, error: 'cookies_expired' });
		expect(db.select().from(t.accounts).get()?.status).toBe('reauth');
		expect(
			db
				.select()
				.from(t.domainEvents)
				.all()
				.some((e) => e.type === 'account.reauth'),
		).toBe(true);
		// A reauth account is skipped until it is linked again.
		expect(await rosterJob(db)).toEqual([]);
	});

	test('check-in: claimed and already claimed are both done; captcha is failed', async () => {
		const db = await linked();
		replies['/checkin'] = () => ({ json: { status: 'already_claimed', reward: null } });
		await checkinJob(db);
		expect(db.select().from(t.checkins).get()?.result).toBe('already_claimed');
		replies['/checkin'] = () => ({ status: 422, json: { error: 'captcha_required', detail: '' } });
		await checkinJob(db);
		expect(db.select().from(t.checkins).get()?.result).toBe('captcha_required');
		expect(
			db
				.select()
				.from(t.domainEvents)
				.all()
				.map((e) => e.type),
		).toContain('checkin.failed');
	});

	test('redeem tries each live code once; cooldowns are retried next time', async () => {
		const db = await linked();
		const prov = { source: 'hoyo-codes', fetchedAt: '', confidence: 'community' as const };
		db.insert(t.codes)
			.values([
				{ game: 'zzz', code: 'NEW', rewards: 'x', firstSeen: '', provenance: prov },
				{ game: 'zzz', code: 'SLOW', rewards: 'x', firstSeen: '', provenance: prov },
				{ game: 'zzz', code: 'OLD', rewards: 'x', firstSeen: '', expiredAt: '2026-01-01', provenance: prov },
			])
			.run();
		let sent: string[] = [];
		replies['/redeem'] = (b) => {
			sent = b.codes as string[];
			return {
				json: {
					results: sent.map((code) =>
						code === 'SLOW'
							? { code, status: 'error', error: 'code_cooldown' }
							: { code, status: 'redeemed' },
					),
				},
			};
		};
		await redeemJob(db);
		expect(sent).toEqual(['NEW', 'SLOW']);
		await redeemJob(db);
		expect(sent).toEqual(['SLOW']);
	});
});

test('calendar banners merge into the banner the news created', () => {
	const existing = [{ id: '3.4:Burning Night Into Day', version: '3.4', featuredIds: ['1601'] }];
	const [match, fresh] = calendarBanners(
		[
			{
				kind: 'agent',
				rerun: false,
				status: 'live',
				version: '3.4',
				start: '2026-12-02T03:00:00+00:00',
				end: '2027-01-12T19:59:00+00:00',
				featured: ['1601'],
				aRanks: ['1151', '1131'],
			},
			{
				kind: 'agent',
				rerun: true,
				status: 'upcoming',
				version: '3.4',
				start: null,
				end: '2027-01-12T19:59:00+00:00',
				featured: ['1041'],
				aRanks: [],
			},
		],
		existing,
	);
	expect(match).toMatchObject({
		id: '3.4:Burning Night Into Day',
		featuredA: ['1151', '1131'],
		startAt: '2026-12-02T03:00:00+00:00',
	});
	expect(match?.channelName).toBeUndefined(); // the news keeps its channel name
	expect(fresh).toMatchObject({ id: '3.4:cal:1041', kind: 'character', isRerun: true });
});
