// Phase 3: event loop retries, timers firing once, catch-up detection, backups and pruning, the run API
// and log redaction. In-memory databases, no network.
import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { missedJobs } from '../src/catchup';
import { drainEvents, MAX_ATTEMPTS } from '../src/events';
import { startHealthServer } from '../src/health';
import type { Job } from '../src/jobs';
import { redact } from '../src/log';
import { backupDb, KEEP_BACKUPS, pruneSnapshots } from '../src/maintenance';
import { JobRunner } from '../src/runner';
import { emit, finishJob, saveSnapshot, startJob } from '../src/store';
import { runTimers } from '../src/timers';

const fresh = () => {
	const db = openDb(':memory:');
	migrateDb(db);
	return db;
};

describe('event loop', () => {
	test('processes in order and retries a failing subscriber up to 5 times', async () => {
		const db = fresh();
		emit(db, 'a', { n: 1 });
		emit(db, 'b', { n: 2 });
		const seen: string[] = [];
		let failB = true;
		const subs = [
			{
				name: 't',
				handle: (e: { type: string }) => {
					if (e.type === 'b' && failB) throw new Error('boom');
					seen.push(e.type);
				},
			},
		];
		expect(await drainEvents(db, subs)).toBe(1); // a done, b failed
		expect(db.select().from(t.domainEvents).all()[1]?.attempts).toBe(1);
		failB = false;
		expect(await drainEvents(db, subs)).toBe(1);
		expect(seen).toEqual(['a', 'b']);
	});
	test('an event that keeps failing is marked dead and stops blocking', async () => {
		const db = fresh();
		emit(db, 'bad', {});
		emit(db, 'good', {});
		const subs = [
			{
				name: 't',
				handle: (e: { type: string }) => {
					if (e.type === 'bad') throw new Error('always');
				},
			},
		];
		for (let i = 0; i < MAX_ATTEMPTS; i++) await drainEvents(db, subs);
		const rows = db.select().from(t.domainEvents).all();
		expect(rows[0]).toMatchObject({ attempts: MAX_ATTEMPTS, lastError: 'Error: always' });
		expect(rows[0]?.processedAt).toBeString();
		await drainEvents(db, subs);
		expect(db.select().from(t.domainEvents).all()[1]?.processedAt).toBeString();
	});
});

describe('timers', () => {
	test('banner.live and banner.ending fire once each', () => {
		const db = fresh();
		const provenance = { source: 'x', fetchedAt: '', confidence: 'official' as const };
		db.insert(t.banners)
			.values({
				game: 'zzz',
				id: '3.4:X',
				channelName: 'X',
				kind: 'character',
				featuredIds: ['1'],
				featuredA: [],
				startAt: '2026-12-01T00:00:00Z',
				endAt: '2026-12-09T12:00:00Z',
				isRerun: false,
				version: '3.4',
				provenance,
			})
			.run();
		const now = new Date('2026-12-08T12:00:00Z');
		expect(runTimers(db, now).sort()).toEqual(['banner.ending 3.4:X', 'banner.live 3.4:X']);
		expect(runTimers(db, now)).toEqual([]);
	});
});

describe('catch-up', () => {
	const jobs: Job[] = [{ name: 'hourly', cron: '0 * * * *', run: async () => null }];
	test('a job that never succeeded is missed', () => {
		expect(missedJobs(fresh(), jobs)).toEqual(['hourly']);
	});
	test('a run after the last scheduled time is not missed; one before it is', () => {
		const db = fresh();
		const id = startJob(db, 'job:hourly');
		finishJob(db, id, {});
		// Pin the finish time so the test does not depend on the wall clock.
		db.update(t.jobs).set({ finishedAt: '2026-12-08T10:30:00.000Z' }).run();
		expect(missedJobs(db, jobs, new Date('2026-12-08T10:50:00Z'))).toEqual([]);
		expect(missedJobs(db, jobs, new Date('2026-12-08T11:05:00Z'))).toEqual(['hourly']);
	});
});

describe('maintenance', () => {
	test('backups are complete SQLite files and only 14 are kept', () => {
		const db = fresh();
		const dir = mkdtempSync(join(tmpdir(), 'gp-bak-'));
		let last = '';
		for (let i = 0; i < KEEP_BACKUPS + 2; i++) last = backupDb(db, dir, new Date(Date.UTC(2026, 0, 1 + i)));
		expect(readdirSync(dir)).toHaveLength(KEEP_BACKUPS);
		expect(existsSync(last)).toBe(true);
		const copy = openDb(last);
		expect(copy.select().from(t.profiles).all()).toEqual([]);
	});
	test('prune keeps the latest snapshot per source and key', () => {
		const db = fresh();
		saveSnapshot(db, 's', 'k', 'one');
		saveSnapshot(db, 's', 'k', 'two');
		const later = new Date(Date.now() + 200 * 86_400_000);
		expect(pruneSnapshots(db, later)).toBe(1);
		expect(db.select().from(t.snapshots).all()).toHaveLength(1);
	});
});

describe('run API', () => {
	test('needs the token, runs jobs and reports health', async () => {
		process.env.WORKER_TOKEN = 'secret-token';
		const db = fresh();
		let ran = 0;
		const runner = new JobRunner(db, [
			{
				name: 'demo',
				cron: '0 * * * *',
				run: async () => {
					ran++;
					return { ok: true };
				},
			},
		]);
		const server = startHealthServer(db, runner, 0);
		const base = `http://localhost:${server.port}`;
		try {
			expect((await fetch(`${base}/run/demo`, { method: 'POST' })).status).toBe(401);
			const res = await fetch(`${base}/run/demo?wait=1`, {
				method: 'POST',
				headers: { authorization: 'Bearer secret-token' },
			});
			expect(await res.json()).toEqual({ job: 'demo', status: 'ok' });
			expect(ran).toBe(1);
			const health = (await (await fetch(`${base}/health`)).json()) as {
				jobs: { name: string; lastStatus: string }[];
			};
			expect(health.jobs[0]).toMatchObject({ name: 'demo', lastStatus: 'ok' });
			expect(
				(
					await fetch(`${base}/run/nope`, {
						method: 'POST',
						headers: { authorization: 'Bearer secret-token' },
					})
				).status,
			).toBe(404);
		} finally {
			server.stop();
		}
	});
});

test('redact masks secrets in objects and cookie strings', () => {
	expect(
		redact({ cookie: 'x', nested: { ltoken: 'y', name: 'ok' }, note: 'ltoken_v2=abc; ltuid_v2=1' }),
	).toEqual({
		cookie: '***',
		nested: { ltoken: '***', name: 'ok' },
		note: 'ltoken_v2=***; ltuid_v2=1',
	});
});
