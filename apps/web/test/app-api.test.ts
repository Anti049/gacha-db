// Server side of the apps (Phase 12B.11) against a database seeded from the fixtures: the snapshot holds one
// profile's data and nothing secret, its ETag follows the content, device tokens and pairing codes behave.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'gp-app-api-'));
process.env.DATA_DIR = dir;
type Api = typeof import('../src/lib/server/app-api.ts');
let api: Api;
let db: ReturnType<typeof import('@gp/db').getDb>;
let t: typeof import('@gp/db').t;
let previous: ReturnType<typeof import('@gp/db').swapDb>;

afterAll(async () => {
	(await import('@gp/db')).swapDb(previous);
});

beforeAll(async () => {
	// The seeded test database (fixtures through the real sync), built in its own process.
	const seed = Bun.spawnSync(['bun', join(import.meta.dir, '../../worker/scripts/seed-test.ts')], {
		env: { ...process.env, DATA_DIR: dir },
	});
	if (seed.exitCode !== 0) throw new Error(seed.stderr.toString());
	const gpdb = await import('@gp/db');
	t = gpdb.t;
	// Use the seeded database even if an earlier test file already opened another one; put that back after.
	db = gpdb.openDb(join(dir, 'planner.sqlite'));
	previous = gpdb.swapDb(db);
	api = await import('../src/lib/server/app-api.ts');
	// A second profile whose data must never appear in the first one's copy.
	db.insert(t.profiles).values({ name: 'OTHER-PROFILE-MARKER', settings: {} }).run();
});

describe('snapshot', () => {
	test('holds the profile, its roster and the game data, and nothing secret', async () => {
		const s = await api.snapshotFor(1, 'zzz');
		expect(s.profileId).toBe(1);
		expect(s.roster.length).toBeGreaterThan(0);
		expect(s.characters.length).toBeGreaterThan(40);
		expect(s.pages?.pulls).toBeTruthy();
		const json = JSON.stringify(s);
		for (const secret of ['ltoken', 'cookie', 'password', 'passwordHash', 'secret', 'OTHER-PROFILE-MARKER'])
			expect(json.toLowerCase()).not.toContain(secret.toLowerCase());
	});

	test('the ETag changes only when the content does', async () => {
		const a = await api.snapshotFor(1, 'zzz');
		const b = await api.snapshotFor(1, 'zzz');
		expect(b.etag).toBe(a.etag);
		db.update(t.roster)
			.set({ level: 50 })
			.where((await import('drizzle-orm')).eq(t.roster.profileId, 1))
			.run();
		const c = await api.snapshotFor(1, 'zzz');
		expect(c.etag).not.toBe(a.etag);
	});

	test('a round trip through snapshotReader gives the shared views the same data', async () => {
		const { dashboardView, snapshotReader, teamView } = await import('@gp/ui/data');
		const { serverReader } = await import('../src/lib/server/reader.ts');
		const s = await api.snapshotFor(1, 'zzz');
		const live = serverReader(1, 'zzz');
		const copy = snapshotReader(JSON.parse(JSON.stringify(s)));
		expect(JSON.stringify(await dashboardView(copy))).toBe(JSON.stringify(await dashboardView(live)));
		expect(JSON.stringify(await teamView(copy, 'owned'))).toBe(JSON.stringify(await teamView(live, 'owned')));
	});
});

describe('devices', () => {
	test('a token finds its device; a removed device stops working', () => {
		const { deviceId, token } = api.registerDevice(1, 1, 'Laptop', 'linux');
		const req = (tk: string) =>
			new Request('http://x/api/app/snapshot', { headers: { authorization: `Bearer ${tk}` } });
		expect(api.deviceFrom(req(token))?.id).toBe(deviceId);
		expect(api.deviceFrom(req('nope'))).toBeNull();
		// Only the hash is stored.
		expect(JSON.stringify(db.select().from(t.devices).all())).not.toContain(token);
		api.removeDevice(1, deviceId);
		expect(api.deviceFrom(req(token))).toBeNull();
	});
});

describe('pairing codes', () => {
	test('single use', () => {
		const { code } = api.createPairingCode(1, 1);
		expect(api.usePairingCode(code)).toEqual({ userId: 1, profileId: 1 });
		expect(api.usePairingCode(code)).toBeNull();
	});
	test('expire after five minutes', () => {
		const now = Date.now();
		const { code } = api.createPairingCode(1, 1, now);
		expect(api.usePairingCode(code, now + api.PAIR_TTL_MS + 1000)).toBeNull();
	});
});
