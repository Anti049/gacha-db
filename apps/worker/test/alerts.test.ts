// Phase 7: which profiles get which alert, dedupe, Discord delivery (to a local stand-in), channel choices,
// the new timer events and the digest text.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { resetSecretKey, seal } from '@gp/db/secrets';
import { digestText } from '../src/alerts/digest';
import { channelsFor, deliver, route } from '../src/alerts/notifier';
import { runTimers } from '../src/timers';

process.env.APP_SECRET = Buffer.from(new Uint8Array(32).fill(9)).toString('base64');
resetSecretKey();
const posts: { embeds: { title: string }[] }[] = [];
let server: ReturnType<typeof Bun.serve>;
beforeAll(() => {
	server = Bun.serve({
		port: 0,
		// Stands in for a Discord webhook: records each post and answers 204 like Discord does.
		fetch: async (req) => {
			posts.push((await req.json()) as never);
			return new Response(null, { status: 204 });
		},
	});
});
afterAll(() => server.stop());

const prov = { source: 'test', fetchedAt: '', confidence: 'official' as const };
async function world() {
	const db = openDb(':memory:');
	migrateDb(db);
	db.insert(t.profiles)
		.values([
			{ name: 'A', settings: {} },
			{ name: 'B', settings: {} },
		])
		.run();
	db.insert(t.characters)
		.values({
			game: 'zzz',
			id: '1651',
			name: 'Kafka',
			rarity: 'S',
			role: 'Anomaly',
			attribute: 'Electric',
			released: true,
			provenance: prov,
		})
		.run();
	db.insert(t.wishlist)
		.values({ profileId: 1, game: 'zzz', characterId: '1651', wanted: true, planned: false })
		.run();
	// Profile 1 set up Discord (sealed, like the Settings page does).
	const sealed = Buffer.from(await seal({ discordWebhook: `http://localhost:${server.port}/hook` })).toString(
		'base64',
	);
	db.update(t.profiles)
		.set({ settings: { alertChannels: sealed } })
		.where((await import('drizzle-orm')).eq(t.profiles.id, 1))
		.run();
	return db;
}
const ev = (type: string, payload: Record<string, unknown>) => ({
	id: 1,
	type,
	payload,
	createdAt: '2026-12-08T12:00:00.000Z',
});

test('a wanted agent announcement goes only to profiles that want them', async () => {
	const db = await world();
	const r = route(db, ev('character.announced', { name: 'Kafka', subject: 'Kafka arrives in Version 3.4' }));
	expect(r.map((x) => [x.profileId, x.alert.type])).toEqual([[1, 'wanted.announced']]);
	expect(route(db, ev('character.announced', { name: 'Someone Else' }))).toEqual([]);
});

test('"banner ends" skips profiles that already own the agent', async () => {
	const db = await world();
	const e = ev('banner.ending', {
		id: '3.4:X',
		featuredIds: ['1651'],
		channelName: 'X',
		endAt: '2027-01-12T00:00:00Z',
	});
	expect(route(db, e)).toHaveLength(1);
	db.insert(t.roster).values({ profileId: 1, game: 'zzz', characterId: '1651', source: 'hoyolab' }).run();
	expect(route(db, e)).toHaveLength(0);
});

test('Discord delivery, then dedupe on replay', async () => {
	const db = await world();
	posts.length = 0;
	const [r] = route(db, ev('character.announced', { name: 'Kafka', subject: 'x' }));
	expect(await deliver(db, r as never)).toEqual(['discord']);
	expect(posts[0]?.embeds[0]?.title).toBe('Kafka announced');
	expect(await deliver(db, r as never)).toEqual([]);
	expect(posts).toHaveLength(1);
});

test('a rule turns a channel off; defaults apply without one', async () => {
	const db = await world();
	expect(channelsFor(db, 1, 'code.new')).toEqual(['discord']);
	db.insert(t.alertRules)
		.values({ profileId: 1, eventType: 'code.new', channels: ['email'], enabled: true })
		.run();
	expect(channelsFor(db, 1, 'code.new')).toEqual(['email']);
});

test('timers: banner.soon 3 days ahead and source.down after 24 h, once each', async () => {
	const db = await world();
	db.insert(t.banners)
		.values({
			game: 'zzz',
			id: '3.5:Y',
			channelName: 'Y',
			kind: 'character',
			featuredIds: ['1651'],
			featuredA: [],
			startAt: '2026-12-10T00:00:00Z',
			endAt: '2027-01-01T00:00:00Z',
			isRerun: false,
			version: '3.5',
			provenance: prov,
		})
		.run();
	db.insert(t.sourceHealth)
		.values({
			source: 'zzz-build',
			lastOk: '2026-12-06T00:00:00Z',
			lastError: 'HTTP 503',
			lastErrorAt: '2026-12-08T11:00:00Z',
			status: 'degraded',
		})
		.run();
	const now = new Date('2026-12-08T12:00:00Z');
	expect(runTimers(db, now).sort()).toEqual([
		'banner.soon 3.5:Y',
		'source.down zzz-build:2026-12-06T00:00:00Z',
	]);
	expect(runTimers(db, now)).toEqual([]);
});

test('the digest lists banners, check-ins and pull priority', async () => {
	const db = await world();
	db.insert(t.banners)
		.values({
			game: 'zzz',
			id: '3.4:X',
			channelName: 'X',
			kind: 'character',
			featuredIds: ['1651'],
			featuredA: [],
			startAt: '2026-12-02T00:00:00Z',
			endAt: '2026-12-12T00:00:00Z',
			isRerun: false,
			version: '3.4',
			provenance: prov,
		})
		.run();
	db.insert(t.engineCache)
		.values({
			profileId: 1,
			kind: 'priority',
			key: 'agents',
			data: [{ id: '1651', gain: 9 }],
			computedAt: '',
		})
		.run();
	const { title, body } = digestText(db, 1, new Date('2026-12-08T12:00:00Z'));
	expect(title).toContain('2026-12-08');
	expect(body).toContain('Kafka until 2026-12-12');
	expect(body).toContain('1. Kafka (+9)');
	expect(body).toContain('CHECK-IN: 0 of the last 7 days');
});
