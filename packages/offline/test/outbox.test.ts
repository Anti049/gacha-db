// The outbox (12C.2, 12C.4): edits show in the copy at once, repeated edits collapse, made-and-deleted
// cancels, sending keeps order and handles each answer, retry gets a new id.
import { describe, expect, test } from 'bun:test';
import { type ChangeAnswer, SNAPSHOT_SCHEMA, type Snapshot } from '@gp/core';
import {
	type Fetch,
	memoryStore,
	pendingKeys,
	queueChange,
	readCopy,
	rejectedChanges,
	retryChange,
	sendOutbox,
	sendSummary,
} from '../src/index';

const base = {
	schema: SNAPSHOT_SCHEMA,
	game: 'zzz',
	etag: 'e1',
	syncedAt: '2026-12-08T09:00:00Z',
	characters: [{ id: '1191', name: 'Ellen' }],
	weapons: [],
	wishlist: [],
	pages: {
		team: {
			saved: [{ id: 7, members: ['a', 'b', 'c'], buddy: null, assignedTo: null, score: 1 }],
			bangboo: [],
		},
	},
	own: { versions: { 'saved_team:7': 3, 'wishlist:1191': 2 }, goals: [] },
} as unknown as Snapshot;

async function storeWithCopy() {
	const store = memoryStore();
	await store.putSnapshot('zzz', 'e1', SNAPSHOT_SCHEMA, base.syncedAt, JSON.stringify(base));
	return store;
}
const copy = async (store: Awaited<ReturnType<typeof storeWithCopy>>) =>
	(await readCopy('zzz', store))?.snapshot as Snapshot;

describe('queueChange', () => {
	test('shows the edit at once, marks it, and makes the next Update download the server copy', async () => {
		const store = await storeWithCopy();
		await queueChange(store, {
			game: 'zzz',
			kind: 'wishlist',
			entityId: '1191',
			op: 'put',
			body: { wanted: true, planned: false, withWeapon: false },
		});
		expect((await copy(store)).wishlist).toEqual([
			{ characterId: '1191', wanted: true, planned: false, withWeapon: false },
		]);
		expect([...(await pendingKeys(store, 'zzz'))]).toEqual(['wishlist:1191']);
		expect((await store.snapshot('zzz'))?.etag).toBe('local-e1');
		const [row] = await store.outbox();
		expect(row?.baseVersion).toBe(2);
	});

	test('a second edit of the same thing replaces the first and keeps its base version', async () => {
		const store = await storeWithCopy();
		const team = { members: ['a', 'b', 'c'], buddy: null, score: 1 };
		await queueChange(store, {
			game: 'zzz',
			kind: 'saved_team',
			entityId: '7',
			op: 'put',
			body: { ...team, assignedTo: 'shiyu:A' },
		});
		await queueChange(store, {
			game: 'zzz',
			kind: 'saved_team',
			entityId: '7',
			op: 'put',
			body: { ...team, assignedTo: 'shiyu:B' },
		});
		const rows = await store.outbox();
		expect(rows.length).toBe(1);
		expect(rows[0]).toMatchObject({ baseVersion: 3, body: { assignedTo: 'shiyu:B' } });
		expect((await copy(store)).pages?.team?.saved[0]?.assignedTo).toBe('shiyu:B');
	});

	test('a team made and deleted offline never reaches the server', async () => {
		const store = await storeWithCopy();
		await queueChange(store, {
			game: 'zzz',
			kind: 'saved_team',
			entityId: 'c:new',
			op: 'put',
			body: { members: ['x', 'y', 'z'] },
		});
		expect((await copy(store)).pages?.team?.saved.map((s) => s.id)).toEqual(['c:new', 7]);
		await queueChange(store, {
			game: 'zzz',
			kind: 'saved_team',
			entityId: 'c:new',
			op: 'delete',
			body: null,
		});
		expect(await store.outbox()).toEqual([]);
		expect((await copy(store)).pages?.team?.saved.map((s) => s.id)).toEqual([7]);
	});
});

describe('sendOutbox', () => {
	test('sends in order with the device time; applied and conflicts leave, rejected stays', async () => {
		const store = await storeWithCopy();
		for (const id of ['c:g1', 'c:g2', 'c:g3'])
			await queueChange(store, {
				game: 'zzz',
				kind: 'goal',
				entityId: id,
				op: 'put',
				body: { target: { kind: 'character', id: '1191' } },
			});
		let sent: { deviceNow: string; changes: { entityId: string; id: string }[] } | undefined;
		const fetch: Fetch = async (_url, init) => {
			sent = JSON.parse(init?.body ?? '{}');
			const [a, b, c] = sent?.changes ?? [];
			const answers: ChangeAnswer[] = [
				{ id: a?.id ?? '', status: 'applied', version: 1, serverId: '41' },
				{
					id: b?.id ?? '',
					status: 'conflict',
					kept: 'server',
					version: 2,
					server: null,
					message: 'This goal was also changed on the web, later',
				},
				{ id: c?.id ?? '', status: 'rejected', message: 'Unknown agent' },
			];
			return new Response(JSON.stringify({ answers }));
		};
		const r = await sendOutbox('https://gp.test', 'tok', store, fetch);
		expect(sent?.changes.map((c) => c.entityId)).toEqual(['c:g1', 'c:g2', 'c:g3']);
		expect(Number.isNaN(Date.parse(sent?.deviceNow ?? ''))).toBe(false);
		expect([r.sent, r.conflicts.length, r.rejected.length]).toEqual([3, 1, 1]);
		expect((await store.outbox()).map((x) => x.status)).toEqual(['rejected']);
		expect(sendSummary(r)).toContain('3 offline changes sent');

		// Retry gives it a new id, so the server doesn't just repeat its old answer.
		const [rej] = await rejectedChanges(store);
		await retryChange(store, rej?.id ?? '');
		const [again] = await store.outbox();
		expect(again?.status).toBe('pending');
		expect(again?.id).not.toBe(rej?.id);
	});

	test('a failed request leaves everything pending', async () => {
		const store = await storeWithCopy();
		await queueChange(store, {
			game: 'zzz',
			kind: 'wishlist',
			entityId: '1191',
			op: 'put',
			body: { wanted: true, planned: false, withWeapon: false },
		});
		await expect(
			sendOutbox('https://gp.test', 'tok', store, async () => new Response('', { status: 502 })),
		).rejects.toThrow();
		expect((await store.outbox()).map((x) => x.status)).toEqual(['pending']);
	});
});
