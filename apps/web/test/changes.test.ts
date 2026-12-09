// Offline edits on the server (12C.5): each change applies once and in order, the conflict rules of 12C.1,
// clock correction, and a rejected change not blocking the rest. Runs against the seeded test database.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OfflineChange } from '@gp/core';

const dir = mkdtempSync(join(tmpdir(), 'gp-changes-'));
let db: ReturnType<typeof import('@gp/db').openDb>;
let t: typeof import('@gp/db').t;
let previous: ReturnType<typeof import('@gp/db').swapDb>;
let applyChanges: typeof import('../src/lib/server/changes.ts').applyChanges;
let eq: typeof import('drizzle-orm').eq;
let agent = '';
const device = { id: 1, profileId: 1 };
const games = ['zzz'];
let n = 0;
/** A change with a fresh id; `minutesAgo` sets its (device) time. */
const ch = (
	c: Partial<OfflineChange> & Pick<OfflineChange, 'kind' | 'entityId'>,
	minutesAgo = 0,
): OfflineChange => ({
	id: `change-${++n}-xxxx`,
	game: 'zzz',
	op: 'put',
	body: null,
	baseVersion: null,
	changedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
	...c,
});
const send = (changes: OfflineChange[], skewMs = 0) =>
	applyChanges(device, changes, skewMs, { games }).answers;
const wish = (wanted: boolean) => ({ wanted, planned: false, withWeapon: false });

beforeAll(async () => {
	const seed = Bun.spawnSync(['bun', join(import.meta.dir, '../../worker/scripts/seed-test.ts')], {
		env: { ...process.env, DATA_DIR: dir },
	});
	if (seed.exitCode !== 0) throw new Error(seed.stderr.toString());
	const gpdb = await import('@gp/db');
	t = gpdb.t;
	db = gpdb.openDb(join(dir, 'planner.sqlite'));
	previous = gpdb.swapDb(db);
	({ applyChanges } = await import('../src/lib/server/changes.ts'));
	({ eq } = await import('drizzle-orm'));
	// An agent not on the seeded wishlist.
	const listed = new Set(
		db
			.select()
			.from(t.wishlist)
			.all()
			.map((w) => w.characterId),
	);
	agent =
		db
			.select()
			.from(t.characters)
			.all()
			.find((c) => !listed.has(c.id))?.id ?? '';
});
afterAll(async () => {
	(await import('@gp/db')).swapDb(previous);
});

const wishRow = (id: string) => db.select().from(t.wishlist).where(eq(t.wishlist.characterId, id)).get();
const goals = () => db.select().from(t.goals).all();

describe('applies once, in order', () => {
	test('the same batch twice changes nothing the second time and gets the same answers', () => {
		const batch = [
			ch({ kind: 'wishlist', entityId: agent, body: wish(true) }),
			ch({
				kind: 'goal',
				entityId: 'c:goal-once',
				body: { target: { kind: 'character', id: agent, level: 60 } },
			}),
		];
		const first = send(batch);
		const before = { wish: wishRow(agent), goals: goals().length };
		const again = send(batch);
		expect(again).toEqual(first);
		expect(wishRow(agent)).toEqual(before.wish);
		expect(goals().length).toBe(before.goals);
		expect(first.map((a) => a.status)).toEqual(['applied', 'applied']);
	});

	test('changes apply in the order they were made (a team made, edited, deleted offline)', () => {
		const team = { members: ['a', 'b', 'c'], buddy: null, assignedTo: null, score: 1 };
		const answers = send([
			ch({ kind: 'saved_team', entityId: 'c:t-order', body: team }),
			ch({
				kind: 'saved_team',
				entityId: 'c:t-order',
				body: { ...team, assignedTo: 'shiyu:A' },
				baseVersion: 1,
			}),
			ch({ kind: 'saved_team', entityId: 'c:t-order', op: 'delete', baseVersion: 2 }),
		]);
		expect(answers.map((a) => a.status)).toEqual(['applied', 'applied', 'applied']);
		expect(
			db.select().from(t.savedTeams).where(eq(t.savedTeams.clientId, 'c:t-order')).get(),
		).toBeUndefined();
	});
});

describe('conflicts (12C.1)', () => {
	test('wishlist: the newer change wins', () => {
		const base = wishRow(agent)?.version ?? 0;
		// The web changes it now; an offline edit from an hour ago on the old version loses.
		send([ch({ kind: 'wishlist', entityId: agent, body: wish(false), baseVersion: base })]);
		const old = send([ch({ kind: 'wishlist', entityId: agent, body: wish(true), baseVersion: base }, 60)])[0];
		expect(old).toMatchObject({ status: 'conflict', kept: 'server' });
		expect(wishRow(agent)?.wanted).toBe(false);
		// A newer offline edit on the old version wins, and says so.
		const newer = send([
			ch({ kind: 'wishlist', entityId: agent, body: wish(true), baseVersion: base }, -1),
		])[0];
		expect(newer).toMatchObject({ status: 'conflict', kept: 'yours' });
		expect(wishRow(agent)?.wanted).toBe(true);
	});

	test('goals: a delete beats an edit, either way round', () => {
		const [made] = send([
			ch({ kind: 'goal', entityId: 'c:g-del', body: { target: { kind: 'character', id: agent } } }),
		]);
		const id = made && 'serverId' in made ? String(made.serverId) : '';
		// Edited on the web (version 2), deleted offline from version 1, earlier: the delete still wins.
		send([
			ch({
				kind: 'goal',
				entityId: id,
				body: { target: { kind: 'character', id: agent, level: 40 } },
				baseVersion: 1,
			}),
		]);
		const del = send([ch({ kind: 'goal', entityId: id, op: 'delete', baseVersion: 1 }, 30)])[0];
		expect(del).toMatchObject({ status: 'conflict', kept: 'yours' });
		expect(goals().some((g) => String(g.id) === id)).toBe(false);
		// Deleted on the web, edited offline: the delete is kept.
		const edit = send([
			ch({ kind: 'goal', entityId: id, body: { target: { kind: 'character', id: agent } }, baseVersion: 2 }),
		])[0];
		expect(edit).toMatchObject({ status: 'conflict', kept: 'server' });
		expect(goals().some((g) => String(g.id) === id)).toBe(false);
	});

	test('teams: new teams from both sides are all kept', () => {
		const before = db.select().from(t.savedTeams).all().length;
		const team = { members: ['a', 'b', 'c'] };
		send([
			ch({ kind: 'saved_team', entityId: 'c:phone', body: team }),
			ch({ kind: 'saved_team', entityId: 'c:laptop', body: team }),
		]);
		db.insert(t.savedTeams)
			.values({ profileId: 1, game: 'zzz', members: ['d', 'e', 'f'] })
			.run(); // the web
		expect(db.select().from(t.savedTeams).all().length).toBe(before + 3);
	});

	test('settings resolve per key', () => {
		const a = send([ch({ kind: 'setting', entityId: 'offlineA', body: { value: 1 } })])[0];
		const b = send([ch({ kind: 'setting', entityId: 'offlineB', body: { value: 2 } })])[0];
		expect([a?.status, b?.status]).toEqual(['applied', 'applied']);
		// A changes again now (version 2); an edit of A made an hour ago on version 1 loses; B is untouched.
		send([ch({ kind: 'setting', entityId: 'offlineA', body: { value: 1 }, baseVersion: 1 })]);
		expect(
			send([ch({ kind: 'setting', entityId: 'offlineA', body: { value: 9 }, baseVersion: 1 }, 60)])[0],
		).toMatchObject({ kept: 'server' });
		const settings = db.select().from(t.profiles).where(eq(t.profiles.id, 1)).get()?.settings as Record<
			string,
			unknown
		>;
		expect([settings.offlineA, settings.offlineB]).toEqual([1, 2]);
	});
});

test('clock correction: a device clock 10 minutes fast does not let an older edit win', () => {
	const base = wishRow(agent)?.version ?? 0;
	const tenMin = 10 * 60_000;
	// Real time: the offline edit was 5 minutes ago, the web's edit now. The device's clock says "+5 min".
	send([ch({ kind: 'wishlist', entityId: agent, body: wish(false), baseVersion: base })]);
	const fast = ch({ kind: 'wishlist', entityId: agent, body: wish(true), baseVersion: base }, 5 - 10);
	// The server sees the device 10 minutes ahead (skew = -10 min) and moves the time back.
	expect(send([fast], -tenMin)[0]).toMatchObject({ status: 'conflict', kept: 'server' });
	expect(wishRow(agent)?.wanted).toBe(false);
});

test('a rejected change does not block the ones after it', () => {
	const answers = send([
		ch({ kind: 'saved_team', entityId: 'c:bad', body: { members: ['only-one'] } }),
		ch({ kind: 'wishlist', entityId: 'no-such-agent', body: wish(true) }),
		ch({ kind: 'rule' as never, entityId: 'x', body: {} }),
		ch({ kind: 'goal', entityId: 'c:after', body: { target: { kind: 'character', id: agent } } }),
	]);
	expect(answers.map((a) => a.status)).toEqual(['rejected', 'rejected', 'rejected', 'applied']);
	expect(answers[0]).toMatchObject({ message: 'A team needs three agents' });
});

test('the snapshot carries versions and goals', async () => {
	const { snapshotFor } = await import('../src/lib/server/app-api.ts');
	const s = await snapshotFor(1, 'zzz');
	expect(s.own?.versions[`wishlist:${agent}`]).toBe(wishRow(agent)?.version);
	expect(s.own?.goals.some((g) => g.target.id === agent)).toBe(true);
});

test('a settings change on the web bumps that key, so an older offline edit of it loses', async () => {
	const { updateSettings } = await import('../src/lib/server/cache.ts');
	send([ch({ kind: 'setting', entityId: 'webKey', body: { value: 'x' } })]); // version 1
	updateSettings(1, (s) => {
		s.webKey = 'from the web';
	});
	const meta = db.select().from(t.profiles).where(eq(t.profiles.id, 1)).get()?.settingsMeta;
	expect(meta?.webKey?.v).toBe(2);
	expect(
		send([ch({ kind: 'setting', entityId: 'webKey', body: { value: 'old' }, baseVersion: 1 }, 5)])[0],
	).toMatchObject({ kept: 'server' });
});
