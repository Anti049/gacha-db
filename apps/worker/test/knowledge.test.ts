// Phase 9C jobs with fixture-backed fetchers: the wiki job stores lore, voice lines, outfits, story, pages
// and activities and skips unchanged revisions; articles and videos upsert; guide drafts never overwrite an
// approved guide; the search index finds what was stored.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ArticleRecord, parsePlaylistItems, parseWikitext } from '@gp/adapter-zzz';
import { FakeProvider, OFF } from '@gp/ai';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { eq, sql } from 'drizzle-orm';
import {
	articlesJob,
	guidesAiJob,
	mentions,
	reviewsJob,
	searchJob,
	upsertGuide,
	videosJob,
	type WikiDeps,
	wikiJob,
} from '../src/knowledge';

const fx = (f: string) =>
	readFileSync(join(import.meta.dir, '../../../packages/adapters/zzz/test/fixtures', f), 'utf8');
const wiki = (f: string) => parseWikitext(JSON.parse(fx(f)));
const prov = { source: 'hoyowiki', fetchedAt: '2026-12-08T00:00:00Z', confidence: 'official' as const };

function seeded() {
	const db = openDb(':memory:');
	migrateDb(db);
	for (const [id, name, fullName] of [
		['1191', 'Ellen', 'Ellen Joe'],
		['1311', 'Ye Shunguang', ''],
		['1501', 'Robin', ''],
	] as const)
		db.insert(t.characters)
			.values({
				game: 'zzz',
				id,
				name,
				rarity: 'S',
				role: 'Attack',
				attribute: 'Ice',
				released: true,
				kit: {
					...(fullName ? { fullName } : {}),
					additionalAbility: 'When another character shares an Attribute.',
					skills: [{ group: 'Basic Attack', name: 'Saw Teeth', text: 'Slashes.' }],
				},
				provenance: prov,
			})
			.run();
	return db;
}

/** Pages by title from the fixtures, at fixed revisions; `fetched` records what was asked for. */
function deps(rev = 1) {
	const pages: Record<string, string> = {
		'Ellen Joe/Lore': wiki('fandom-ellen-lore.json'),
		'Ellen Joe/Voice-Overs': wiki('fandom-ellen-vo.json'),
		'Ellen Scissorhands': wiki('fandom-outfit.json'),
		'A Brief Rest': wiki('fandom-episode.json'),
		'Victoria Housekeeping Co.': wiki('fandom-faction.json'),
		'Deadly Assault': wiki('fandom-deadly-assault.json'),
		'Hollow Zero': wiki('fandom-hollow-zero.json'),
	};
	const cats: Record<string, string[]> = {
		Outfits: ['Ellen Scissorhands'],
		Episodes: ['A Brief Rest'],
		Factions: ['Victoria Housekeeping Co.'],
	};
	const fetched: string[] = [];
	const d: WikiDeps = {
		categoryMembers: async (c) => cats[c] ?? [],
		revisionIds: async (titles) => new Map(titles.filter((x) => x in pages).map((x) => [x, rev])),
		pagesWikitext: async (titles) => {
			fetched.push(...titles);
			return titles.flatMap((title) => (pages[title] ? [{ title, revid: rev, text: pages[title] }] : []));
		},
	};
	return { d, fetched };
}

describe('wiki job', () => {
	test('stores every kind and skips unchanged pages on the next run', async () => {
		const db = seeded();
		const { d, fetched } = deps();
		const r = await wikiJob(db, {}, d);
		expect(r).toMatchObject({ lore: 1, voice: 1, outfits: 1, story: 1 });
		const lore = db.select().from(t.wikiPages).where(eq(t.wikiPages.title, 'Ellen Joe/Lore')).get();
		expect(lore?.subjectId).toBe('1191');
		expect(lore?.url).toBe('https://zenless-zone-zero.fandom.com/wiki/Ellen_Joe/Lore');
		expect(db.select().from(t.voiceLines).all().length).toBeGreaterThan(30);
		expect(db.select().from(t.outfits).get()).toMatchObject({
			characterId: '1191',
			name: 'Ellen Scissorhands',
		});
		expect(db.select().from(t.story).get()?.characters).toEqual(['1311']);
		expect(
			db.select().from(t.activities).where(eq(t.activities.id, 'deadly-assault')).get()?.reset,
		).toContain('two weeks');
		expect(
			db
				.select()
				.from(t.guides)
				.all()
				.some((g) => g.status === 'wiki'),
		).toBe(true);

		const again = deps();
		await wikiJob(db, {}, again.d);
		expect(again.fetched).toEqual([]); // same revisions: nothing refetched
		expect(fetched.length).toBeGreaterThan(5);
	});
});

describe('articles, videos, reviews', () => {
	test('articles upsert with mentions, videos and an external how-to', async () => {
		const db = seeded();
		const a: ArticleRecord = {
			url: 'https://www.zzz-build.com/news/robin-zzz-kit',
			title: 'Robin ZZZ: Kit, Release, W-Engine and Best Teams',
			summary: 'Share summary.',
			publishedAt: '2026-10-30T00:00:00Z',
			image: null,
			videos: [
				{
					id: 'QMaLuHg8cRs',
					title: 'Why Robin Is Broken',
					channel: 'Razor_ct',
					channelUrl: null,
					publishedAt: null,
					thumb: null,
					url: 'https://www.youtube.com/watch?v=QMaLuHg8cRs',
				},
			],
			howTo: 'How to play Robin in ZZZ',
		};
		await articlesJob(db, {}, async () => [a]);
		await articlesJob(db, {}, async () => [a]); // twice: still one row each
		expect(db.select().from(t.articles).all()).toHaveLength(1);
		expect(db.select().from(t.articles).get()?.mentions).toEqual(['1501']);
		expect(db.select().from(t.media).get()?.mentions).toEqual(['1501']);
		expect(
			db
				.select()
				.from(t.guides)
				.all()
				.filter((g) => g.status === 'external'),
		).toHaveLength(1);
	});
	test('without an API key the videos job reads nothing (the public feeds are disallowed by robots.txt)', async () => {
		const db = seeded();
		let called = false;
		expect(
			await videosJob(
				db,
				{},
				async () => {
					called = true;
					return [];
				},
				'',
			),
		).toEqual({ skipped: 'Set YOUTUBE_API_KEY to follow channels' });
		expect(called).toBe(false);
	});
	test('videos from the official channel are "official"', async () => {
		const db = seeded();
		const r = await videosJob(
			db,
			{},
			async () => parsePlaylistItems(JSON.parse(fx('youtube-playlist-items.json'))),
			'test-key',
		);
		expect(r.videos).toBe(1);
		expect(
			db
				.select()
				.from(t.media)
				.all()
				.every((m) => m.kind === 'official'),
		).toBe(true);
	});
	test('review links per released agent', async () => {
		const db = seeded();
		await reviewsJob(db);
		const links = db.select().from(t.reviews).where(eq(t.reviews.characterId, '1191')).all();
		expect(links.map((l) => l.url)).toContain('https://www.prydwen.gg/zenless/characters/ellen');
	});
	test('mentions match whole names only', () => {
		expect(
			mentions('Robin and Ellen teams', [
				{ id: 'r', name: 'Robin' },
				{ id: 'e', name: 'Ellen' },
				{ id: 'x', name: 'Rob' },
			]),
		).toEqual(['r', 'e']);
	});
});

describe('guide drafts', () => {
	test('off does nothing; drafts once per kit; approved guides stay', async () => {
		const db = seeded();
		expect(await guidesAiJob(db, {}, OFF)).toEqual({ skipped: 'AI assist is off' });
		const fake = new FakeProvider([{ text: '1. Open.' }, { text: '1. Open.' }, { text: '1. Open.' }]);
		const r = await guidesAiJob(db, {}, fake);
		expect(r.made).toBe(3); // no Mindscapes in these kits, so no investment proposals
		const ellen = db
			.select()
			.from(t.guides)
			.all()
			.find((g) => g.title === 'How to play Ellen');
		expect(ellen?.status).toBe('draft');
		// Same kits: nothing new to draft (the fake would throw if it were asked).
		expect((await guidesAiJob(db, {}, new FakeProvider([]))).made).toBe(0);
		// An approved guide is never replaced by a draft.
		db.update(t.guides)
			.set({ status: 'approved', body: 'Mine.' })
			.where(eq(t.guides.id, ellen?.id ?? 0))
			.run();
		upsertGuide(db, {
			category: 'agents',
			label: 'HOW TO PLAY',
			title: 'x',
			status: 'draft',
			body: 'new',
			sourceKey: ellen?.sourceKey ?? '',
		});
		expect(
			db
				.select()
				.from(t.guides)
				.where(eq(t.guides.id, ellen?.id ?? 0))
				.get()?.body,
		).toBe('Mine.');
	});
});

describe('search index', () => {
	test('finds agents, lore and voice lines by word prefix', async () => {
		const db = seeded();
		await wikiJob(db, {}, deps().d);
		await searchJob(db);
		const hits = (q: string) =>
			db.all<{ kind: string; title: string }>(
				sql`SELECT kind, title FROM search_index WHERE search_index MATCH ${q} ORDER BY rank LIMIT 20`,
			);
		expect(hits('ellen').some((h) => h.kind === 'agent')).toBe(true);
		expect(hits('lollipop').some((h) => h.kind === 'lore')).toBe(true);
		expect(hits('teamilk').some((h) => h.kind === 'voice')).toBe(true);
		await searchJob(db); // rebuilding replaces, never duplicates
		expect(hits('ellen').filter((h) => h.kind === 'agent')).toHaveLength(1);
	});
});

describe('investment values', () => {
	test('proposals are parsed, clamped and stored once per agent', async () => {
		const db = seeded();
		db.update(t.characters)
			.set({ kit: { mindscapes: [{ name: 'M1', text: 'More damage.' }], skills: [] } })
			.where(eq(t.characters.id, '1191'))
			.run();
		const fake = new FakeProvider([
			{ text: 'Sure: {"M1":{"gain":4,"why":"crit"},"W":{"gain":99,"why":"sig"},"M9":{"gain":1}}' },
		]);
		await guidesAiJob(db, { ids: '1191' }, fake);
		const rows = db.select().from(t.investmentValues).all();
		expect(rows.map((r) => [r.investment, r.gain, r.status]).sort()).toEqual([
			['M1', 4, 'proposed'],
			['W', 15, 'proposed'],
		]);
		await guidesAiJob(db, { ids: '1191' }, new FakeProvider([])); // already proposed: no new call
	});
});
