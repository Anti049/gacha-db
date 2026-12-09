// Phase 9B in the worker, against a fake orchestrator (no VM, no network): webhook signatures and age,
// runs stored from webhooks and polls with each failure alerted once, the maintenance guard, the stamina
// target from the farming plan, and inventory OCR proposals.
import { describe, expect, test } from 'bun:test';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { DailiesClient, type DailiesRun, signBody, verifyWebhook } from '@gp/server';
import { route } from '../src/alerts/notifier';
import {
	countsFromOcr,
	guardVersion,
	handleWebhook,
	inventoryJob,
	maintenanceHours,
	pollJob,
	targetsJob,
} from '../src/dailies';

function fresh() {
	const db = openDb(':memory:');
	migrateDb(db);
	return db;
}
const events = (db: ReturnType<typeof fresh>) =>
	db
		.select()
		.from(t.domainEvents)
		.all()
		.map((e) => e.type);

/** A fake orchestrator behind a fetch function: records calls, answers from `state`. */
function fakeOrchestrator(state: { status: Record<string, unknown>; runs: DailiesRun[] }) {
	const calls: { method: string; path: string; body: unknown }[] = [];
	const fetcher = (async (url: string, init: RequestInit = {}) => {
		const path = new URL(url).pathname + new URL(url).search;
		const body = init.body ? JSON.parse(String(init.body)) : undefined;
		calls.push({ method: init.method ?? 'GET', path, body });
		if (path === '/status') return Response.json(state.status);
		if (path.startsWith('/runs?')) return Response.json(state.runs);
		if (path === '/config')
			return Response.json({
				runAt: '04:30',
				retries: 1,
				games: { zzz: { enabled: true, tasks: {}, timeoutMin: 30 } },
			});
		if (path === '/runs' && init.method === 'POST') return Response.json({ id: 'r-after' }, { status: 202 });
		if (path.includes('/screenshots/')) return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
		return new Response(null, { status: 204 });
	}) as unknown as typeof fetch;
	return { client: new DailiesClient('http://dailies:8790', 'tok', fetcher), calls };
}

const idle = { vm: 'stopped', backend: 'libvirt', current: null, nextRun: null, pausedUntil: null };

describe('webhooks', () => {
	test('a correct signature passes; a wrong one, a changed body or an old body does not', () => {
		const body = JSON.stringify({ type: 'run.started', runId: 'r1', at: new Date().toISOString() });
		expect(verifyWebhook('s', body, signBody('s', body)).ok).toBe(true);
		expect(verifyWebhook('s', body, signBody('other', body))).toEqual({ ok: false, reason: 'bad signature' });
		expect(verifyWebhook('s', `${body} `, signBody('s', body))).toEqual({
			ok: false,
			reason: 'bad signature',
		});
		const old = JSON.stringify({ type: 'run.started', at: new Date(Date.now() - 6 * 60_000).toISOString() });
		expect(verifyWebhook('s', old, signBody('s', old))).toEqual({ ok: false, reason: 'too old' });
		expect(verifyWebhook('', body, signBody('', body)).ok).toBe(false);
	});

	test('a run from webhooks: one failure event with screenshots, one finished event', () => {
		const db = fresh();
		const at = new Date().toISOString();
		handleWebhook(db, { type: 'run.started', runId: 'r1', at, trigger: 'schedule' });
		handleWebhook(db, { type: 'game.finished', runId: 'r1', game: 'zzz', result: 'ok', durationS: 900, at });
		handleWebhook(db, {
			type: 'game.failed',
			runId: 'r1',
			game: 'hsr',
			error: 'Stuck on a popup',
			screenshots: ['hsr-1.png', '../evil.png'],
			at,
		});
		handleWebhook(db, {
			type: 'game.failed',
			runId: 'r1',
			game: 'hsr',
			error: 'Stuck on a popup',
			screenshots: ['hsr-1.png'],
			at,
		}); // a retried delivery
		handleWebhook(db, { type: 'run.finished', runId: 'r1', result: 'partial', at });
		expect(events(db).filter((e) => e.startsWith('dailies.'))).toEqual([
			'dailies.game.failed',
			'dailies.run.finished',
		]);
		const hsr = db
			.select()
			.from(t.automationGameResults)
			.all()
			.find((g) => g.game === 'hsr');
		expect(hsr?.screenshots).toEqual(['hsr-1.png']); // the unsafe name was dropped
		expect(db.select().from(t.automationRuns).get()?.result).toBe('partial');
	});
});

describe('poll', () => {
	test('catches a run whose webhooks were missed, once', async () => {
		const db = fresh();
		const run: DailiesRun = {
			id: 'r2',
			startedAt: '2026-12-08T10:00:00Z',
			finishedAt: '2026-12-08T11:00:00Z',
			result: 'failed',
			trigger: 'schedule',
			error: null,
			games: [{ game: 'zzz', result: 'failed', durationS: 60, error: 'Crashed', screenshots: [] }],
		};
		const { client } = fakeOrchestrator({ status: idle, runs: [run] });
		expect(await pollJob(db, client)).toMatchObject({ finished: 1, failed: 1 });
		expect(await pollJob(db, client)).toMatchObject({ finished: 0, failed: 0 });
		expect(
			events(db).filter((e) => e === 'dailies.game.failed' || e === 'dailies.run.finished'),
		).toHaveLength(2);
	});

	test('a run past every timeout is reported as overdue once', async () => {
		const db = fresh();
		const current = {
			id: 'r3',
			game: 'zzz',
			step: 'battery',
			startedAt: new Date(Date.now() - 90 * 60_000).toISOString(),
		};
		const { client } = fakeOrchestrator({ status: { ...idle, vm: 'running', current }, runs: [] });
		await pollJob(db, client);
		await pollJob(db, client);
		expect(events(db).filter((e) => e === 'dailies.run.overdue')).toHaveLength(1);
	});
});

describe('maintenance guard', () => {
	test('reads the window length from the notice', () => {
		expect(maintenanceHours('It will take about five hours to complete.')).toBe(5);
		expect(maintenanceHours('It will take approximately 3 hours.')).toBe(3);
		expect(maintenanceHours('No length given')).toBe(5);
	});

	test('pauses until the window ends, then starts an update-then-run for that game', async () => {
		const db = fresh();
		const { client, calls } = fakeOrchestrator({ status: idle, runs: [] });
		const updateAt = new Date(Date.now() - 60 * 60_000).toISOString(); // started an hour ago, 5 h long
		const pending = await guardVersion(db, { game: 'zzz', version: '3.5', updateAt }, client);
		expect(calls.at(-1)).toMatchObject({ method: 'POST', path: '/pause', body: { until: pending?.at } });
		await pollJob(db, client); // still inside the window: no run
		expect(calls.some((c) => c.path === '/runs' && c.method === 'POST')).toBe(false);
		const after = await guardVersion(
			db,
			{ game: 'zzz', version: '3.5', updateAt: new Date(Date.now() - 6 * 3_600_000).toISOString() },
			client,
		);
		expect(after).toBeNull(); // a window already over does nothing
		// Move the pending time into the past and poll: the update-then-run starts.
		db.update(t.appSettings)
			.set({ value: { ...pending, at: new Date(Date.now() - 1000).toISOString() } })
			.run();
		expect(await pollJob(db, client)).toMatchObject({ afterMaintenance: { runId: 'r-after', game: 'zzz' } });
		expect(calls.find((c) => c.path === '/runs' && c.method === 'POST')?.body).toEqual({
			games: ['zzz'],
			tasks: { update: true },
			trigger: 'after-maintenance',
		});
	});
});

describe('stamina target and inventory', () => {
	test('the farming plan’s top activity becomes the ZZZ tool’s target', async () => {
		const db = fresh();
		const p = db
			.insert(t.profiles)
			.values({ name: 'Me', settings: {} })
			.returning({ id: t.profiles.id })
			.get();
		db.insert(t.goals)
			.values({ profileId: p.id, game: 'zzz', target: { kind: 'character', id: '1191' } })
			.run();
		db.insert(t.builds)
			.values({
				game: 'zzz',
				characterId: '1191',
				weapons: [],
				discSets: [],
				materials: [{ name: 'Ice Chip', count: 30 }],
				provenance: { source: 'x', fetchedAt: 'now', confidence: 'community' },
			} as never)
			.run();
		db.insert(t.materials)
			.values({
				game: 'zzz',
				name: 'Ice Chip',
				activity: 'Combat Simulation: Ice',
				batteryPerRun: 20,
				dropsPerRun: 5,
				confidence: 'estimate',
			})
			.run();
		const { client, calls } = fakeOrchestrator({ status: idle, runs: [] });
		expect(await targetsJob(db, client)).toMatchObject({
			set: [{ tool: 'ZenlessZoneZero-OneDragon', activity: 'Combat Simulation: Ice' }],
		});
		expect(calls.at(-1)).toMatchObject({
			method: 'PUT',
			path: '/tools/ZenlessZoneZero-OneDragon/target',
			body: { game: 'zzz', material: 'Ice Chip', runs: 6 },
		});
	});

	test('OCR text becomes count proposals for known materials only', async () => {
		expect([
			...countsFromOcr('Ice Chip x42\nEther Chip\n17\nRandom 99', ['Ice Chip', 'Ether Chip', 'Fire Chip']),
		]).toEqual([
			['Ice Chip', 42],
			['Ether Chip', 17],
		]);
		const db = fresh();
		db.insert(t.profiles).values({ name: 'Me', settings: {} }).run();
		db.insert(t.materials)
			.values({
				game: 'zzz',
				name: 'Ice Chip',
				activity: 'a',
				batteryPerRun: 20,
				dropsPerRun: 5,
				confidence: 'estimate',
			})
			.run();
		handleWebhook(db, {
			type: 'inventory.captured',
			runId: 'r9',
			game: 'zzz',
			screenshots: ['inv-1.png'],
			at: new Date().toISOString(),
		});
		const { client } = fakeOrchestrator({ status: idle, runs: [] });
		expect(await inventoryJob(db, client, async () => 'Ice Chip ×1,204')).toEqual({ proposed: 1 });
		expect(db.select().from(t.inventoryProposals).get()).toMatchObject({
			materialId: 'Ice Chip',
			count: 1204,
			status: 'proposed',
		});
	});
});

describe('alerts', () => {
	test('a failed game alerts admins with its screenshot attached', () => {
		const db = fresh();
		db.insert(t.profiles).values({ name: 'Me', settings: {} }).run(); // no users yet: every profile is admin
		const [r] = route(db, {
			id: 1,
			type: 'dailies.game.failed',
			payload: { runId: 'r1', game: 'hsr', error: 'Stuck', screenshots: ['hsr-1.png'] },
			createdAt: 'now',
		});
		expect(r?.alert).toMatchObject({
			type: 'admin.dailies.failed',
			title: 'In-game dailies failed: Honkai: Star Rail',
			attachment: { kind: 'dailies-screenshot', runId: 'r1', name: 'hsr-1.png' },
		});
		const vm = route(db, {
			id: 2,
			type: 'dailies.run.finished',
			payload: { runId: 'r2', result: 'failed', error: 'VM did not boot', games: [] },
			createdAt: 'now',
		});
		expect(vm[0]?.alert.type).toBe('admin.dailies.vm');
	});
});
