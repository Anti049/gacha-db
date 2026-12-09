// Phase 9C parsers against saved pages: the ZZZ Fandom wiki (wikitext), zzz-build articles (JSON-LD) and a
// YouTube channel feed. A layout change upstream shows up here as a failing test.
import { describe, expect, test } from 'bun:test';
import {
	ACTIVITY_PAGES,
	agentIds,
	pagesFromQuery,
	parseActivity,
	parseArticle,
	parseArticleList,
	parseEpisode,
	parseGeneric,
	parseLore,
	parseOutfit,
	parsePlaylistItems,
	parseVoiceLines,
	parseWikitext,
	sections,
	templates,
	uploadsPlaylist,
	wikiPlain,
} from '../src';

const fx = (f: string) => Bun.file(new URL(`./fixtures/${f}`, import.meta.url)).text();
const wiki = async (f: string) => parseWikitext(JSON.parse(await fx(f)));

describe('wikitext', () => {
	test('templates keep nested values whole', () => {
		const [t] = templates('{{Box|a = [[X|Y]] {{Color|Buzz|z}}|b=2|pos}}');
		expect(t?.params.a).toBe('[[X|Y]] {{Color|Buzz|z}}');
		expect(t?.params['1']).toBe('pos');
	});
	test('plain text keeps link labels and inline template text', () => {
		expect(wikiPlain("'''Hi''' [[Foo|bar]] {{Color|Buzz|loud}} {{Navbox}}<ref>x</ref>")).toBe('Hi bar loud');
	});
	test('sections split on == headings ==', () => {
		expect(sections('lead\n==A==\none\n===B===\ntwo').map((s) => s.heading)).toEqual(['', 'A', 'B']);
	});
});

describe('fandom', () => {
	test('voice lines: text lines in page order, sound-only lines skipped', async () => {
		const lines = parseVoiceLines(await wiki('fandom-ellen-vo.json'));
		expect(lines[0]).toMatchObject({
			group: 'Menu',
			title: 'Agent Acquired',
			text: "I've been waiting for you, Master.",
		});
		expect(lines.some((l) => l.group === 'Quality Time' && l.title.startsWith('Eye Contact'))).toBe(true);
		expect(lines.every((l) => l.text.length > 0)).toBe(true);
		expect(lines.some((l) => l.group === 'Combat')).toBe(false);
		expect(new Set(lines.map((l) => l.key)).size).toBe(lines.length);
	});
	test('lore: profile summary, intel pairs, trivia; navigation dropped', async () => {
		const lore = parseLore(await wiki('fandom-ellen-lore.json'));
		expect(lore.summary).toStartWith('Ellen Joe is a laid-back Shark Thiren');
		const heads = lore.sections.map((s) => s.heading);
		expect(heads).toContain('Agent Intel');
		expect(heads).toContain('Trivia');
		expect(heads).not.toContain('Navigation');
		expect(lore.sections.find((s) => s.heading === 'Agent Intel')?.text).toStartWith(
			'Agent Details\nEllen is a maid',
		);
		expect(lore.facts['Agent story']).toBe('The Midnight Pursuit (B)');
	});
	test('outfit infobox', async () => {
		expect(parseOutfit('Ellen Scissorhands', await wiki('fandom-outfit.json'))).toEqual({
			id: '3111910',
			name: 'Ellen Scissorhands',
			agent: 'Ellen Joe',
			kind: 'Default',
			description: "The sharp scissors of Victoria Housekeeping, if only she weren't sleeping...",
			obtain: 'Ellen Joe',
			image: 'Agent Ellen Joe Portrait.png',
		});
	});
	test('episode infobox: main story, order and cast', async () => {
		const e = parseEpisode('A Brief Rest', await wiki('fandom-episode.json'));
		expect(e).toMatchObject({ kind: 'Main Story', chapter: 'To Be Fuel for the Night', sort: '02.06.04' });
		expect(e?.characters).toContain('Ye Shunguang');
		expect(
			agentIds(e?.characters ?? [], [
				{ id: '1', name: 'Ye Shunguang' },
				{ id: '2', name: 'Zhao' },
			]).sort(),
		).toEqual(['1', '2']);
	});
	test('faction page: lead and infobox facts', async () => {
		const f = parseGeneric(await wiki('fandom-faction.json'));
		expect(f.summary).toStartWith('Victoria Housekeeping Co. is a housekeeping agency');
		expect(f.facts.Leader).toBe('Von Lycaon');
		expect(f.facts.Members).toContain('Ellen Joe');
	});
	test('activities: lead, rules and the reset sentence', async () => {
		const meta = ACTIVITY_PAGES.find((a) => a.id === 'deadly-assault');
		if (!meta) throw new Error('no meta');
		const a = parseActivity(meta, await wiki('fandom-deadly-assault.json'));
		expect(a.facts[0]).toContain('permanent high-risk combat mode');
		expect(a.facts.some((f) => f.startsWith('Lineup Lock and Reset'))).toBe(true);
		expect(a.reset).toContain('every two weeks');
	});
	test('batched query pages', async () => {
		const pages = pagesFromQuery(JSON.parse(await fx('fandom-query.json')));
		expect(pages.map((p) => p.title)).toEqual(['Ellen Joe/Lore', 'Shiyu Defense', 'Ellen Scissorhands']);
		const shiyu = ACTIVITY_PAGES.find((a) => a.id === 'shiyu');
		if (!shiyu) throw new Error('no meta');
		const a = parseActivity(shiyu, pages[1]?.text ?? '');
		expect(a.reset).toContain('15 days');
	});
});

describe('zzz-build articles', () => {
	test('index lists article URLs', async () => {
		const urls = parseArticleList(await fx('zzzbuild-patch-notes.html'));
		expect(urls[0]).toBe('https://www.zzz-build.com/news/phoenix-zzz-worth-it');
		expect(urls.length).toBe(6);
	});
	test('article: headline, share summary, date, image, videos, how-to name', async () => {
		const a = parseArticle(await fx('zzzbuild-article.html'));
		expect(a?.title).toStartWith('Robin ZZZ: Kit, Release');
		expect(a?.publishedAt).toBe('2026-10-30T00:00:00Z');
		expect(a?.image).toEndWith('thumbnail.webp');
		expect(a?.videos[0]).toMatchObject({ id: 'QMaLuHg8cRs', channel: 'Razor_ct' });
		expect(a?.howTo).toBe('How to play Robin in ZZZ (3.4 beta)');
	});
});

describe('youtube', () => {
	test('Data API playlist items; private videos skipped; uploads playlist id', async () => {
		const v = parsePlaylistItems(JSON.parse(await fx('youtube-playlist-items.json')));
		expect(v).toEqual([
			{
				id: 'sample00001',
				title: 'Sunbringer Character Demo | Zenless Zone Zero',
				channel: 'Zenless Zone Zero',
				channelId: 'UC2SpC8rL9LaeQriE4YNdyzA',
				publishedAt: '2026-12-06T10:00:00Z',
				thumb: 'https://i.ytimg.com/vi/sample00001/mqdefault.jpg',
				url: 'https://www.youtube.com/watch?v=sample00001',
			},
		]);
		expect(uploadsPlaylist('UC2SpC8rL9LaeQriE4YNdyzA')).toBe('UU2SpC8rL9LaeQriE4YNdyzA');
	});
});

import { headingText } from '../src/fandom';
// Lead paragraphs and headings must come out clean even when templates nest or sit inside headings.
import { firstParagraph } from '../src/wikitext';

test('firstParagraph skips nested lead templates; headings drop icons', () => {
	const text =
		"{{Tabs|{{Specialty|Anomaly}}|Tutorial/About Agent Specialties}}\n{{Description|x}}\n'''Anomaly''' is one of the [[Specialties]] in the game, with a sentence long enough to count.\n\n== Overview ==\nBody.";
	expect(firstParagraph(text)).toBe(
		'Anomaly is one of the Specialties in the game, with a sentence long enough to count.',
	);
	expect(headingText('{{Icon|Frost}} Frost')).toBe('Frost');
});

// Achievement infoboxes become checklist rows; pages without one are skipped.
import { parseAchievement } from '../src/fandom';

test('parseAchievement reads the infobox', () => {
	const text =
		'{{Achievement Infobox\n|title        = Another Good Deed\n|id           = 3003025\n|category     = Exploration\n|group        = Investigation Zone Adventures\n|description  = Successfully rescue the trapped TOPS investigator in the [[Timesworn Hills]] area.\n|rank         = Bronze\n}}';
	expect(parseAchievement('Another Good Deed (Achievement)', text)).toMatchObject({
		id: '3003025',
		name: 'Another Good Deed',
		category: 'Exploration',
		group: 'Investigation Zone Adventures',
		description: 'Successfully rescue the trapped TOPS investigator in the Timesworn Hills area.',
		rank: 'Bronze',
	});
	expect(parseAchievement('Achievements', 'no box here')).toBeNull();
});
