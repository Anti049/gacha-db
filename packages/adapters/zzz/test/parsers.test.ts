// Every parser against real saved responses (test/fixtures). A layout change upstream shows up here as a
// failing test instead of silently bad data. Refresh fixtures by re-saving the same URLs.
import { describe, expect, test } from 'bun:test';
import {
	agentSlugs,
	amountsFromOcr,
	announcementsFrom,
	classifySubject,
	entryModules,
	eventId,
	matchName,
	parseAgentEntry,
	parseAvatars,
	parseBuild,
	parseCatalogEntry,
	parseChannels,
	parseEnnead,
	parseEventPost,
	parseEvents,
	parseList,
	parsePost,
	parseSeria,
	parseTeams,
	parseTiers,
	parseVersionNotice,
	parseWeaponEntry,
	parseWeapons,
	parseWikiList,
	splitRefinements,
	tidyRewards,
	toUtc,
} from '../src/index';

const fx = (name: string) => Bun.file(new URL(`fixtures/${name}`, import.meta.url)).text();

const avatarsRaw = await fx('enka-avatars.json');
const locsRaw = await fx('enka-locs.json');
const { records: agents, signatures } = parseAvatars(avatarsRaw, locsRaw);
// What the database knows after the Enka stage: used for name → id matching in later sources.
const knownChars = agents.map((a) => ({ id: a.id ?? '', name: a.name ?? '' }));
const weapons = parseWeapons(await fx('enka-weapons.json'), locsRaw, signatures).records;
const knownWeapons = weapons.map((w) => ({ id: w.id ?? '', name: w.name ?? '' }));
const known = { characters: knownChars, weapons: knownWeapons };

describe('Enka store', () => {
	test('maps three known agents', () => {
		const by = (name: string) => agents.find((a) => a.name === name);
		expect(by('Miyabi')).toMatchObject({
			id: '1091',
			rarity: 'S',
			role: 'Anomaly',
			attribute: 'Ice',
			attributeVariant: 'Frost',
		});
		expect(by('Sunbringer')).toMatchObject({
			id: '1601',
			role: 'Armorer',
			attribute: 'Fire',
			attributeVariant: 'Genesis Flare',
		});
		expect(by('Robin')).toMatchObject({ id: '1661', role: 'Defense', attribute: 'Ether' });
		expect(by('Robin')?.iconUrl).toBe('https://enka.network/ui/zzz/IconRole1661.png');
	});
	test('maps every specialty and attribute in the fixture', () => {
		expect(agents.length).toBe(65);
		expect(parseAvatars(avatarsRaw, locsRaw).unmatched).toEqual([]);
	});
	test('links signature W-Engines to their agent', () => {
		expect(weapons.find((w) => w.id === '14166')).toMatchObject({
			rarity: 'S',
			role: 'Defense',
			signatureFor: '1661',
		});
	});
	test('an unknown specialty is reported, not guessed', () => {
		const odd = JSON.stringify({
			9999: { Name: 'X', Rarity: 4, ProfessionType: 'Dancer', ElementTypes: ['Fire'], Image: '/x.png' },
		});
		expect(parseAvatars(odd, '{"en":{}}').unmatched[0]).toContain('Dancer');
	});
});

describe('name matching', () => {
	test('matches full names, aliases and prefixes', () => {
		expect(matchName('Severian Lowell', knownChars)?.name).toBe('Severian');
		expect(matchName('Nekomiya Mana', knownChars)?.name).toBe('Nekomata');
		expect(matchName('Hoshimi Miyabi', knownChars)?.name).toBe('Miyabi');
		expect(matchName('Nobody At All', knownChars)).toBeUndefined();
	});
});

describe('HoYoWiki', () => {
	test('agent with a full kit: faction, Additional Ability, skills, Mindscapes, stats', async () => {
		const { faction, kit } = parseAgentEntry(
			entryModules(await fx('wiki-entry-agent-severian.json')),
			'Severian Lowell',
		);
		expect(faction).toBeString();
		expect(kit.additionalAbility).toBeString();
		expect(kit.additionalAbility?.length).toBeGreaterThan(20);
		expect(kit.coreName).toBe('Endless Breeze');
		expect(kit.skills?.length).toBeGreaterThan(10);
		expect(kit.mindscapes).toHaveLength(6);
		expect(Object.keys(kit.stats ?? {}).length).toBeGreaterThanOrEqual(3);
		// No markup survives.
		expect(JSON.stringify(kit)).not.toMatch(/<span|<\/?p>|<color/);
	});
	test('a new agent with placeholder skills keeps faction and skips empty skills', async () => {
		const { faction, kit } = parseAgentEntry(
			entryModules(await fx('wiki-entry-agent-sunbringer.json')),
			'Sunbringer',
		);
		expect(faction).toBe('Roscaelifer');
		expect(kit.skills).toEqual([]);
		expect(kit.signatureWeapon).toBeUndefined(); // "Coming soon" counts as empty
	});
	test('W-Engine effect splits into R1–R5', async () => {
		const w = parseWeaponEntry(entryModules(await fx('wiki-entry-weapon.json')));
		expect(w.refinements).toHaveLength(5);
		expect(w.refinements?.[0]).toContain('18%');
		expect(w.refinements?.[4]).toContain('30%');
		expect(w.stats?.map((s) => s.label)).toEqual(['Base DEF', 'DEF']);
	});
	test('splitRefinements leaves single-value effects alone', () => {
		expect(splitRefinements('ATK +10%')).toEqual([]);
	});
	test('catalog: disc set pieces, Bangboo skills and German labels', async () => {
		const discItem = parseWikiList(await fx('wiki-list-12.json'))[0];
		const disc = parseCatalogEntry('disc', discItem!, entryModules(await fx('wiki-entry-disc.json')));
		expect(disc).toMatchObject({ kind: 'disc', name: 'Monument of the Star', rarity: 'S' });
		expect(disc.data?.twoPiece).toBe('DEF +16%');
		expect(String(disc.data?.fourPiece)).toContain('CRIT Rate increases by 12%');
		const boo = parseCatalogEntry(
			'bangboo',
			parseWikiList(await fx('wiki-list-15.json'))[1]!,
			entryModules(await fx('wiki-entry-bangboo.json')),
		);
		expect(boo).toMatchObject({ name: 'Sleepwalkerboo', rarity: 'S' });
		expect((boo.data?.skills as unknown[] | undefined)?.length).toBeGreaterThan(0);
		const mat = parseCatalogEntry(
			'material',
			parseWikiList(await fx('wiki-list-14.json'))[0]!,
			entryModules(await fx('wiki-entry-material.json')),
		);
		expect(mat.data?.obtain).toEqual(['Notorious Hunt', 'Outpost Logistics']);
	});
});

describe('HoYoLAB news', () => {
	test('classifies real subjects', () => {
		expect(classifySubject('V3.4 Limited-Time Channels')).toBe('banner');
		expect(classifySubject('Version 3.4 "The Finality of the Day" Update Announcement')).toBe('version');
		expect(classifySubject('Version 3.4 "The Finality of the Day" Pre-Download & Update Notice')).toBe(
			'version',
		);
		expect(classifySubject('"All-New Program" Event Details')).toBe('event');
		expect(classifySubject('Version 3.4 New Stock in the Store')).toBe('other');
	});
	test('server time converts to UTC with an explicit offset', () => {
		expect(toUtc('2027/01/12 14:59', -5)).toBe('2027-01-12T19:59:00.000Z');
		expect(toUtc('2026/12/02 06:00', 8)).toBe('2026-12-01T22:00:00.000Z');
	});
	test('channel notice → two Agent and two W-Engine banners', async () => {
		const banners = parseChannels(parsePost(await fx('post-47607045.json')), known);
		expect(banners.map((b) => b.channelName)).toEqual([
			'Burning Night Into Day',
			'Dragonfire Mirage',
			'Radiant Timbre',
			'Iridescent Starsong',
		]);
		const first = banners[0];
		expect(first).toMatchObject({
			id: '3.4:Burning Night Into Day',
			kind: 'character',
			featuredIds: ['1601'],
			startAt: null,
			version: '3.4',
		});
		expect(first?.endAt).toBe('2027-01-12T19:59:00.000Z');
		expect(banners[1]?.kind).toBe('weapon');
	});
	test('version notice → update time and the new agents it lists', async () => {
		const { version, newAgents } = parseVersionNotice(parsePost(await fx('post-47627486.json')));
		expect(version).toMatchObject({ version: '3.4', updateAt: '2026-12-01T22:00:00.000Z' });
		expect(newAgents).toEqual(['Sunbringer', 'Robin', 'Kafka']);
	});
	test('event notice → period, requirement and pull value', async () => {
		const e = parseEventPost(parsePost(await fx('post-47619881.json')));
		expect(e).toMatchObject({
			id: 'all-new-program',
			name: 'All-New Program',
			startAt: null,
			rewardTypes: ['Encrypted Master Tape'],
		});
		expect(e?.premiumCurrency).toEqual({ amount: 1600, confidence: 'official' });
		expect(e?.requirements).toContain('Inter-Knot Lv. 5');
	});
	test('announcements from a feed', async () => {
		const items = parseList(await fx('news-1.json'));
		const posts = [parsePost(await fx('post-47627486.json'))];
		const ann = announcementsFrom({ items, posts });
		expect(ann.some((a) => a.kind === 'banner')).toBe(true);
		expect(ann.filter((a) => a.kind === 'character').map((a) => a.characterName)).toEqual([
			'Sunbringer',
			'Robin',
			'Kafka',
		]);
	});
});

describe('zzz-build', () => {
	test('tier list', async () => {
		const { records } = parseTiers(await fx('tier-list.html'), knownChars);
		expect(records.length).toBeGreaterThan(50);
		expect(records[0]).toMatchObject({ tier: 'T0', role: 'Crit DPS', asOf: '2026-11-11' });
	});
	test('best teams', async () => {
		const { records } = parseTeams(await fx('best-teams.html'), knownChars);
		expect(records.length).toBeGreaterThan(40);
		expect(records[0]).toMatchObject({ mode: 'shiyu', stage: 'Stage 5-1', appearance: 11.6 });
		expect(records[0]?.members).toHaveLength(3);
		expect(records.some((r) => r.mode === 'deadly-assault')).toBe(true);
	});
	test('events schedule ids match the news ids', async () => {
		const events = parseEvents(await fx('events.html'));
		expect(events.length).toBeGreaterThan(30);
		expect(events[0]).toMatchObject({ id: 'summer-waves-rolls-in', startAt: '2026-07-29T04:00:00.000Z' });
		expect(eventId('"Summer Waves Rolls In" Event Details')).toBe('summer-waves-rolls-in');
	});
	test('build page: names and counts only', async () => {
		const b = parseBuild(
			await fx('build-severian.html'),
			await fx('materials-severian.html'),
			'1461',
			'severian',
		);
		expect(b.weapons).toEqual(['Incarcerating Grip']);
		expect(b.discSets).toEqual({ four: "Dawn's Bloom", two: ['Woodpecker Electro'] });
		expect(b.materials?.[0]).toEqual({ name: 'Denny', count: 3705000 });
		expect(b.mainStats).toEqual({ '4': ['CRIT Rate', 'CRIT DMG'], '5': ['Wind DMG%'], '6': ['ATK%'] });
		expect(b.subPriority).toEqual(['CRIT Rate', 'CRIT DMG', 'ATK%', 'PEN', 'Flat ATK']);
		expect(b.skillPriority?.[0]).toBe('Core Skill');
		expect(agentSlugs(await fx('tier-list.html'))[0]).toEqual({ name: 'Claret', slug: 'claret' });
	});
});

describe('codes and OCR', () => {
	test('hoyo-codes keeps working codes and tidies rewards', async () => {
		const codes = parseSeria(await fx('codes-seria.json'));
		expect(codes.find((c) => c.code === 'ZZZ34SUNBRINGER')?.rewards).toBe('Polychrome ×60, Denny ×6,666');
		expect(tidyRewards('Polychrome*60;Denny*6,666')).toBe('Polychrome ×60, Denny ×6,666');
	});
	test('ennead marks inactive codes expired', async () => {
		const codes = parseEnnead(await fx('codes-ennead.json'));
		expect(codes.some((c) => c.expiredAt)).toBe(true);
		expect(codes.find((c) => c.code === 'ZENLESSGIFT')?.expiredAt).toBeUndefined();
	});
	test('OCR text → amounts', () => {
		expect(amountsFromOcr('x300\n ×20 x5')).toEqual([300, 20]);
	});
});
