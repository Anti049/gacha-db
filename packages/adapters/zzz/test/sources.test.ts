// Every ZZZ source's run() against the fixture router: the real fetch → parse path with no network. Each
// source must return records, ask only for the URLs it is meant to, and match names to the known ids.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SourceContext } from '@gp/core';
import { resetHttpState, useFetch } from '@gp/http';
import { fetchArticles, fetchChannel, resetFeed, zzz } from '../src';
import { fixtureFetch, requested } from './fixture-fetch';

beforeAll(() => {
	resetHttpState();
	resetFeed();
	useFetch(fixtureFetch);
});
afterAll(() => useFetch(null));

/** Names → ids as the database would know them after the Enka run (the merge step supplies these). */
let known: SourceContext['known'] = { characters: [], weapons: [] };

describe('sources through the fixture router', () => {
	test('Enka gives agents and W-Engines (and fills the known ids for the rest)', async () => {
		const [avatars, weapons] = [zzz.sources.characters?.[0], zzz.sources.weapons?.[0]];
		const a = await avatars?.run({ known });
		const w = await weapons?.run({ known });
		expect(a?.records.length).toBeGreaterThan(40);
		expect(w?.records.length).toBeGreaterThan(40);
		known = {
			characters: (a?.records ?? []).map((r) => ({ id: String(r.id), name: String(r.name) })),
			weapons: (w?.records ?? []).map((r) => ({ id: String(r.id), name: String(r.name) })),
		};
	});

	test('HoYoWiki adds kit text to saved agents and W-Engines, and lists the catalog', async () => {
		const agents = await zzz.sources.characters?.[1]?.run({ known });
		expect(
			agents?.records.find(
				(r) => (r.kit as { fullName?: string } | undefined)?.fullName === 'Severian Lowell',
			),
		).toBeTruthy();
		const weapons = await zzz.sources.weapons?.[1]?.run({ known });
		expect(weapons?.records.length).toBeGreaterThan(0);
		const catalog = await zzz.sources.catalog?.[0]?.run({ known });
		const kinds = new Set(catalog?.records.map((r) => r.kind));
		expect([...kinds].sort()).toEqual(['bangboo', 'disc', 'enemy', 'material']);
	});

	test('HoYoLAB news gives versions, banners, events and announcements from the saved posts', async () => {
		const run = async (k: keyof typeof zzz.sources) =>
			(await zzz.sources[k]?.[0]?.run({ known }))?.records ?? [];
		expect((await run('versions')).length).toBeGreaterThan(0);
		expect((await run('banners')).length).toBeGreaterThan(0);
		expect((await run('events')).length).toBeGreaterThan(0);
		expect((await run('announcements')).length).toBeGreaterThan(0);
		// One feed pass serves all four sources: the list is read once.
		expect(requested.filter((u) => u.includes('getNewsList') && u.endsWith('type=1'))).toHaveLength(1);
	});

	test('zzz-build tiers, usage, events and builds (pages it has not saved are skipped, not invented)', async () => {
		expect((await zzz.sources.tiers?.[0]?.run({ known }))?.records.length).toBeGreaterThan(20);
		expect((await zzz.sources.usage?.[0]?.run({ known }))?.records.length).toBeGreaterThan(5);
		expect((await zzz.sources.events?.[1]?.run({ known }))?.records.length).toBeGreaterThan(0);
		const builds = await zzz.sources.builds?.[0]?.run({ known });
		expect(builds?.records).toHaveLength(1);
		expect(builds?.unmatched?.some((u) => u.startsWith('zzz-build build page missing'))).toBe(true);
	});

	test('both code sources', async () => {
		for (const s of zzz.sources.codes ?? [])
			expect((await s.run({ known })).records.length).toBeGreaterThan(0);
	});

	test('articles and videos', async () => {
		expect((await fetchArticles(2)).length).toBeGreaterThan(0);
		expect(await fetchChannel('UC2SpC8rL9LaeQriE4YNdyzA', '')).toEqual([]);
		expect((await fetchChannel('UC2SpC8rL9LaeQriE4YNdyzA', 'test-key')).length).toBeGreaterThan(0);
	});
});
