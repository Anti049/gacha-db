// Phase 13: running it. Each monitoring signal reaches a channel; the worker's health verdict; restoring a
// backup (with its checks); re-reading stored raw responses after a parser fix.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { resetSecretKey, seal } from '@gp/db/secrets';
import { ADAPTERS } from '@gp/server';
import { eq } from 'drizzle-orm';
import { deliver, route } from '../src/alerts/notifier';
import { healthProblems, SCHEDULER_STALL_MS } from '../src/health';
import { backupDb, restoreDb } from '../src/maintenance';
import { saveSnapshot } from '../src/store';
import { renormalise } from '../src/sync';

process.env.APP_SECRET = Buffer.from(new Uint8Array(32).fill(7)).toString('base64');
resetSecretKey();
const posts: { embeds: { title: string }[] }[] = [];
let hook: ReturnType<typeof Bun.serve>;
beforeAll(() => {
	// A stand-in Discord webhook.
	hook = Bun.serve({
		port: 0,
		fetch: async (req) => {
			posts.push((await req.json()) as never);
			return new Response(null, { status: 204 });
		},
	});
});
afterAll(() => hook.stop());

test('every monitoring signal (13.2) reaches the profile on Discord', async () => {
	const db = openDb(':memory:');
	migrateDb(db);
	db.insert(t.profiles).values({ name: 'Me', settings: {} }).run();
	const sealed = Buffer.from(await seal({ discordWebhook: `http://localhost:${hook.port}/hook` })).toString(
		'base64',
	);
	db.update(t.profiles)
		.set({ settings: { alertChannels: sealed } })
		.where(eq(t.profiles.id, 1))
		.run();
	// source.down goes to email by default; this profile chose Discord for it in Settings.
	db.insert(t.alertRules)
		.values({ profileId: 1, eventType: 'source.down', channels: ['discord'], enabled: true })
		.run();
	const signals = [
		['source.down', { source: 'zzz-build', since: '2026-12-01', error: 'HTTP 500' }],
		['account.reauth', { profileId: 1, accountId: 1, game: 'zzz', uid: '1000' }],
		['checkin.failed', { profileId: 1, game: 'zzz', day: '2026-12-08', result: 'captcha_required' }],
	] as const;
	posts.length = 0;
	for (const [type, payload] of signals) {
		const routed = route(db, { id: 1, type, payload, createdAt: '2026-12-08T12:00:00Z' });
		expect(routed.length).toBe(1);
		expect(await deliver(db, routed[0] as never)).toEqual(['discord']);
	}
	expect(posts.map((p) => p.embeds[0]?.title)).toEqual([
		'Data source down: zzz-build',
		'Sign in to HoYoLAB again',
		'Check-in failed (zzz)',
	]);
});

describe('health verdict', () => {
	const now = new Date('2026-12-08T12:00:00Z');
	const job = (
		name: string,
		o: Partial<{ lastStartedAt: string; lastStatus: string; lastError: string }> = {},
	) =>
		({
			name,
			cron: null,
			running: false,
			lastStatus: null,
			lastStartedAt: null,
			lastFinishedAt: null,
			lastOkAt: null,
			lastError: null,
			...o,
		}) as never;
	const longAgo = new Date(now.getTime() - 3_600_000);
	test('healthy while the minute timer runs', () => {
		const jobs = [job('timers', { lastStartedAt: new Date(now.getTime() - 60_000).toISOString() })];
		expect(healthProblems(jobs, { scheduled: true, startedAt: longAgo, now })).toEqual([]);
	});
	test('a stalled scheduler is a problem, after the start-up grace and only when scheduling is on', () => {
		const stale = [
			job('timers', { lastStartedAt: new Date(now.getTime() - SCHEDULER_STALL_MS - 1000).toISOString() }),
		];
		expect(healthProblems(stale, { scheduled: true, startedAt: longAgo, now })).toHaveLength(1);
		expect(
			healthProblems(stale, { scheduled: true, startedAt: new Date(now.getTime() - 60_000), now }),
		).toEqual([]);
		expect(healthProblems(stale, { scheduled: false, startedAt: longAgo, now })).toEqual([]);
	});
	test('a failed backup is a problem', () => {
		const jobs = [job('backup', { lastStatus: 'error', lastError: 'disk full' })];
		expect(healthProblems(jobs, { scheduled: false, startedAt: longAgo, now })).toEqual([
			'The last backup failed: disk full',
		]);
	});
});

describe('restore (13.1)', () => {
	test('puts a backup in place and keeps the replaced database', () => {
		const dir = mkdtempSync(join(tmpdir(), 'gp-restore-'));
		const target = join(dir, 'planner.sqlite');
		// The "stack" runs in its own process, as in real use, and has stopped when restore runs.
		const script = `
			const { openDb, t } = await import('@gp/db');
			const { migrateDb } = await import('@gp/db/migrate');
			const { backupDb } = await import('${join(import.meta.dir, '../src/maintenance.ts')}');
			const db = openDb(${JSON.stringify(target)});
			migrateDb(db);
			db.insert(t.profiles).values({ name: 'Before', settings: {} }).run();
			console.log(backupDb(db, ${JSON.stringify(join(dir, 'backups'))}));
			db.update(t.profiles).set({ name: 'After a bad day' }).run();`;
		const run = Bun.spawnSync(['bun', '-e', script], { cwd: import.meta.dir });
		if (run.exitCode !== 0) throw new Error(run.stderr.toString());
		const backup = run.stdout.toString().trim();
		const { replaced } = restoreDb(backup, { target });
		expect(replaced && existsSync(replaced)).toBe(true);
		const back = openDb(target);
		expect(back.select().from(t.profiles).get()?.name).toBe('Before');
		expect(readdirSync(join(dir, 'backups')).some((f) => f.startsWith('before-restore-'))).toBe(true);
	});
	test('refuses a file that is not a planner database, and a running stack', () => {
		const dir = mkdtempSync(join(tmpdir(), 'gp-restore-'));
		const junk = join(dir, 'junk.sqlite');
		writeFileSync(junk, 'not sqlite at all');
		expect(() => restoreDb(junk, { target: join(dir, 'planner.sqlite') })).toThrow();
		const other = openDb(join(dir, 'other.sqlite'));
		other.$client.exec('CREATE TABLE x (a)');
		other.$client.close();
		expect(() => restoreDb(join(dir, 'other.sqlite'), { target: join(dir, 'planner.sqlite') })).toThrow(
			'not a Gacha Planner',
		);
		const target = join(dir, 'planner.sqlite');
		const live = openDb(target);
		migrateDb(live);
		const backup = backupDb(live, join(dir, 'backups'));
		expect(() => restoreDb(backup, { target, inUse: true })).toThrow('still running');
		expect(() => restoreDb(backup, { target, inUse: true, force: true })).not.toThrow();
		live.$client.close();
	});
});

test('renormalise re-reads stored responses: codes come back without fetching', async () => {
	const db = openDb(':memory:');
	migrateDb(db);
	const fixture = join(import.meta.dir, '../../../packages/adapters/zzz/test/fixtures/codes-seria.json');
	saveSnapshot(db, 'hoyo-codes', 'codes', await Bun.file(fixture).text());
	const { runs } = renormalise(db, ADAPTERS.zzz as never, 'hoyo-codes');
	expect(runs.map((r) => [r.kind, r.ok])).toEqual([['codes', true]]);
	expect(db.select().from(t.codes).all().length).toBe(runs[0]?.count ?? -1);
	expect(runs[0]?.count).toBeGreaterThan(0);
	// A source that keeps no raw responses is listed as skipped; an unknown one does nothing.
	expect(renormalise(db, ADAPTERS.zzz as never, 'hoyolab-news').skipped.length).toBeGreaterThan(0);
	expect(renormalise(db, ADAPTERS.zzz as never, 'nope')).toEqual({ runs: [], skipped: [] });
	// As of a date before anything was stored: nothing to read, so the run fails and says why.
	const before = renormalise(db, ADAPTERS.zzz as never, 'hoyo-codes', new Date('2000-01-01'));
	expect(before.runs[0]?.error).toContain('no stored response');
});
