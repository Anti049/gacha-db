// Nightly live checks (Phase 11.5): each source once against the real site, checking only the shape and that
// the counts are plausible. Not part of `bun test` (the file name does not end in .test.ts); CI runs it on a
// schedule with `bun test ./packages/adapters/zzz/test/live/sources.live.ts`. Never touches an account.
import { describe, expect, test } from 'bun:test';
import type { SourceContext } from '@gp/core';
import { categoryMembers, wikiList, zzz } from '../../src';

const T = 120_000; // polite gaps make a full list take a while
let known: SourceContext['known'] = { characters: [], weapons: [] };

describe('live sources', () => {
	test(
		'Enka store: more than 40 agents and W-Engines',
		async () => {
			const a = await zzz.sources.characters?.[0]?.run({ known });
			const w = await zzz.sources.weapons?.[0]?.run({ known });
			expect(a?.records.length).toBeGreaterThan(40);
			expect(w?.records.length).toBeGreaterThan(40);
			known = {
				characters: (a?.records ?? []).map((r) => ({ id: String(r.id), name: String(r.name) })),
				weapons: (w?.records ?? []).map((r) => ({ id: String(r.id), name: String(r.name) })),
			};
		},
		T,
	);

	test(
		'HoYoWiki: the agent and enemy menus list entries',
		async () => {
			expect((await wikiList(8)).items.length).toBeGreaterThan(40);
			const enemies = (await wikiList(13)).items;
			expect(enemies.length).toBeGreaterThan(100);
			// Weaknesses still come on the list items.
			expect(enemies.some((e) => (e.filter_values?.enemy_weakness?.values ?? []).length > 0)).toBe(true);
		},
		T,
	);

	test(
		'HoYoLAB news: a version notice and at least one banner that has not ended long ago',
		async () => {
			expect((await zzz.sources.versions?.[0]?.run({ known }))?.records.length).toBeGreaterThan(0);
			const banners = (await zzz.sources.banners?.[0]?.run({ known }))?.records ?? [];
			const recent = banners.filter((b) => Date.parse(String(b.endAt)) > Date.now() - 45 * 86_400_000);
			expect(recent.length).toBeGreaterThan(0);
		},
		T,
	);

	test(
		'zzz-build: tiers and team usage',
		async () => {
			expect((await zzz.sources.tiers?.[0]?.run({ known }))?.records.length).toBeGreaterThan(20);
			expect((await zzz.sources.usage?.[0]?.run({ known }))?.records.length).toBeGreaterThan(5);
		},
		T,
	);

	test(
		'codes: at least one source answers',
		async () => {
			const counts = await Promise.all(
				(zzz.sources.codes ?? []).map((s) =>
					s.run({ known }).then(
						(r) => r.records.length,
						() => 0,
					),
				),
			);
			expect(Math.max(...counts)).toBeGreaterThan(0);
		},
		T,
	);

	test.skipIf(process.env.GP_WIKI === 'off')(
		'Fandom wiki API answers',
		async () => {
			expect((await categoryMembers('Playable_Agents', 200)).length).toBeGreaterThan(20);
		},
		T,
	);
});
