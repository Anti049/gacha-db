// The local copy (12B.7): ETag-aware refresh, icons only when their hash changed, a newer schema never
// replaces the copy, and the stored copy reads back as a GameReader with icons as data: URLs.
import { describe, expect, test } from 'bun:test';
import { SNAPSHOT_SCHEMA, type Snapshot } from '@gp/core';
import { type Fetch, memoryStore, readCopy, refreshCopy, toBase64 } from '../src/index';

const snap = (etag: string, iconHash = 'h1', schema = SNAPSHOT_SCHEMA): Snapshot =>
	({
		schema,
		game: 'zzz',
		profileId: 1,
		profileName: 'Me',
		builtAt: '2026-12-08T10:00:00Z',
		syncedAt: '2026-12-08T09:00:00Z',
		etag,
		version: '3.4',
		characters: [{ id: '1191', name: 'Ellen', iconUrl: 'https://enka.example/ellen.png' }],
		weapons: [],
		banners: [],
		events: [],
		tiers: {},
		usage: [],
		rules: [],
		roster: [],
		wishlist: [],
		account: null,
		teams: { owned: [], projected: [] },
		engine: {},
		catalog: {},
		builds: [],
		codes: [],
		announced: [],
		icons: [{ kind: 'character', id: '1191', hash: iconHash }],
	}) as unknown as Snapshot;

/** A stand-in server: serves `current`, answers 304 to a matching If-None-Match, and counts icon requests. */
function server(current: () => Snapshot) {
	const calls = { icons: 0 };
	const fetch: Fetch = async (url, init) => {
		if (url.includes('/api/app/icons/')) {
			calls.icons++;
			return new Response(new Uint8Array([1, 2, 3]));
		}
		const s = current();
		if (init?.headers?.['if-none-match'] === `"${s.etag}"`) return new Response(null, { status: 304 });
		return new Response(JSON.stringify(s));
	};
	return { fetch, calls };
}

describe('refreshCopy', () => {
	test('downloads once, then 304; icons only when their hash changes', async () => {
		const store = memoryStore();
		let current = snap('e1');
		const s = server(() => current);
		expect(await refreshCopy('https://gp.test', 'tok', 'zzz', store, s.fetch)).toBe('updated');
		expect(s.calls.icons).toBe(1);
		expect(await refreshCopy('https://gp.test', 'tok', 'zzz', store, s.fetch)).toBe('current');
		current = snap('e2'); // new data, same icon
		expect(await refreshCopy('https://gp.test', 'tok', 'zzz', store, s.fetch)).toBe('updated');
		expect(s.calls.icons).toBe(1);
		current = snap('e3', 'h2'); // the icon changed
		await refreshCopy('https://gp.test', 'tok', 'zzz', store, s.fetch);
		expect(s.calls.icons).toBe(2);
	});

	test('a copy with another schema is not stored; the old one stays', async () => {
		const store = memoryStore();
		let current = snap('e1');
		const s = server(() => current);
		await refreshCopy('https://gp.test', 'tok', 'zzz', store, s.fetch);
		current = snap('e9', 'h1', SNAPSHOT_SCHEMA + 1);
		expect(await refreshCopy('https://gp.test', 'tok', 'zzz', store, s.fetch)).toBe('app-too-old');
		expect((await store.snapshot('zzz'))?.etag).toBe('e1');
	});
});

test('readCopy turns stored icons into data: URLs', async () => {
	const store = memoryStore();
	await refreshCopy('https://gp.test', 'tok', 'zzz', store, server(() => snap('e1')).fetch);
	const copy = await readCopy('zzz', store);
	const [ellen] = (await copy?.reader.characters()) ?? [];
	expect(ellen?.iconUrl).toBe(`data:image/webp;base64,${toBase64(new Uint8Array([1, 2, 3]))}`);
	expect(await readCopy('genshin', store)).toBeNull();
});

test('toBase64 handles large buffers', () => {
	const big = new Uint8Array(200_000).fill(65);
	expect(atob(toBase64(big)).length).toBe(200_000);
});
