// Source: the ZZZ Fandom wiki (zenless-zone-zero.fandom.com), Phase 9C. Its text is CC BY-SA 3.0, so we
// may keep it with credit: every record carries its page URL and the pages show the licence. We read page
// wikitext through the MediaWiki API (50 pages per request, revision ids first so unchanged pages are not
// fetched again) at one request every 2 seconds. Images and audio stay on the wiki: we keep file names.
import { getJson } from '@gp/http';
import { matchName, type Named, slug } from './text';
import { firstParagraph, listValue, sections, templates, wikiPlain } from './wikitext';

export const FANDOM = 'https://zenless-zone-zero.fandom.com';
const API = `${FANDOM}/api.php`;
const GAP = 2000;
export const FANDOM_LICENSE = 'CC BY-SA 3.0';

/** The wiki URL of a page title. */
export const pageUrl = (title: string) =>
	`${FANDOM}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/')}`;
/** The wiki's direct URL for a file (image or audio), for showing it from the wiki. */
export const fileUrl = (file: string) =>
	`${FANDOM}/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, '_'))}`;

// ── Fetching ──

interface QueryPage {
	title: string;
	missing?: boolean;
	revisions?: { revid: number; slots?: { main?: { content?: string } } }[];
}

/** Category members (page titles), following continuation, up to `max`. */
export async function categoryMembers(category: string, max = 2000): Promise<string[]> {
	const out: string[] = [];
	let cont: string | undefined;
	do {
		const url = `${API}?action=query&format=json&formatversion=2&list=categorymembers&cmnamespace=0&cmlimit=500&cmtitle=${encodeURIComponent(`Category:${category}`)}${cont ? `&cmcontinue=${encodeURIComponent(cont)}` : ''}`;
		const r = await getJson<{
			query?: { categorymembers?: { title: string }[] };
			continue?: { cmcontinue?: string };
		}>(url, { minGapMs: GAP });
		out.push(...(r.query?.categorymembers ?? []).map((m) => m.title));
		cont = r.continue?.cmcontinue;
	} while (cont && out.length < max);
	return out.slice(0, max);
}

/** Current revision ids of up to any number of titles (50 per request); missing pages are left out. */
export async function revisionIds(titles: string[]): Promise<Map<string, number>> {
	const out = new Map<string, number>();
	for (let i = 0; i < titles.length; i += 50) {
		const batch = titles.slice(i, i + 50);
		const url = `${API}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=ids&titles=${encodeURIComponent(batch.join('|'))}`;
		const r = await getJson<{ query?: { pages?: QueryPage[] } }>(url, { minGapMs: GAP });
		for (const p of r.query?.pages ?? []) {
			const rev = p.revisions?.[0]?.revid;
			if (!p.missing && rev) out.set(p.title, rev);
		}
	}
	return out;
}

/** Wikitext of many pages, 50 per request. Redirects are followed; the result is keyed by the final title. */
export async function pagesWikitext(
	titles: string[],
): Promise<{ title: string; revid: number; text: string }[]> {
	const out: { title: string; revid: number; text: string }[] = [];
	for (let i = 0; i < titles.length; i += 50) {
		const batch = titles.slice(i, i + 50);
		const url = `${API}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=ids|content&rvslots=main&titles=${encodeURIComponent(batch.join('|'))}`;
		const r = await getJson<{ query?: { pages?: QueryPage[] } }>(url, { minGapMs: GAP, timeoutMs: 60_000 });
		out.push(...pagesFromQuery(r));
	}
	return out;
}

/** Pages with content from an action=query&prop=revisions response (exported for the fixture test). */
export function pagesFromQuery(r: { query?: { pages?: QueryPage[] } }) {
	return (r.query?.pages ?? []).flatMap((p) => {
		const rev = p.revisions?.[0];
		const text = rev?.slots?.main?.content;
		return !p.missing && rev && text !== undefined ? [{ title: p.title, revid: rev.revid, text }] : [];
	});
}

/** The wikitext out of an action=parse response (both formatversion 1 and 2). */
export function parseWikitext(r: { parse?: { wikitext?: string | { '*': string } } }): string {
	const w = r.parse?.wikitext;
	return typeof w === 'string' ? w : (w?.['*'] ?? '');
}

// ── Parsers (pure; tested against saved pages) ──

/** Voice-over keys → the wiki's own line titles. Unknown keys get a readable version of the key. */
const VO_TITLES: Record<string, string> = {
	'gacha-getchar': 'Agent Acquired',
	charselect: 'Agent Selected',
	charconfirm: 'Squad Confirmed',
	menuhello: 'Hang Out: Greeting',
	idle: 'Idle',
	eyek: 'Eye Contact',
	distancefar: 'Falling Behind',
	followstop: 'Hang Out: Stopped',
	switchavatar: 'Switching Agents',
	photo: 'Photo',
	support: 'Support',
	getcoin: 'Gear Coins',
	getgear: 'Resonium Obtained',
	sealchoose: 'Choosing a Resonium',
	sealspend: 'Spending',
	sealpressure: 'Pressure',
	heal: 'Healed',
	hurt: 'Hurt',
	pressuredown: 'Pressure Down',
	pressureup: 'Pressure Up',
	removecurse: 'Corruption Removed',
	ejection: 'Ejected',
	unlockmap: 'Map Unlocked',
	positiveaspiration: 'Good Aspiration',
	negativeaspiration: 'Bad Aspiration',
	entergameshop: 'Arcade',
	'gameshop-win': 'Arcade: Win',
	'gameshop-lose': 'Arcade: Lose',
	'gameshop-kill': 'Arcade: Kill',
	'gameshop-die': 'Arcade: Die',
	enterflowershop: 'Flower Shop',
};
const GROUP: Record<string, string> = { QualityTime: 'Quality Time' };

export interface VoiceLine {
	key: string;
	group: string;
	title: string;
	text: string;
	sort: number;
}

/**
 * Voice lines from an agent's "/Voice-Overs" page: every {{VO}} block's "<key>_<n>_tx" parameters, in page
 * order. Lines that are only sound files (combat grunts, "_file") have no text and are skipped.
 */
export function parseVoiceLines(wikitext: string): VoiceLine[] {
	const out: VoiceLine[] = [];
	for (const t of templates(wikitext, 'VO')) {
		const group = GROUP[t.params.type ?? ''] ?? (t.params.type || 'Other');
		for (const [k, v] of Object.entries(t.params)) {
			const m = k.match(/^(.+?)_(\d+(?:_\d+)?)_tx$/);
			if (!m?.[1] || !v.trim()) continue;
			const base = m[1];
			const n = m[2] ?? '1';
			const title = VO_TITLES[base] ?? base.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
			out.push({
				key: `${group}:${base}_${n}`,
				group,
				title: n === '1' ? title : `${title} ${n.replace('_', '.')}`,
				text: wikiPlain(v),
				sort: out.length,
			});
		}
	}
	return out;
}

export interface LorePage {
	summary: string;
	sections: { heading: string; text: string }[];
	facts: Record<string, string>;
}

/** Sections of an agent's "/Lore" page worth showing, in page order. Navigation and references are dropped. */
const LORE_SKIP =
	/^(references|navigation|other languages|change history|gallery|character mentions|commissions and events|video store promotion)$/i;

/** An agent's "/Lore" page: profile summary, sections (introduction, profile, impressions, intel, trivia). */
export function parseLore(wikitext: string): LorePage {
	const out: LorePage = { summary: '', sections: [], facts: {} };
	for (const s of sections(wikitext)) {
		if (!s.heading || LORE_SKIP.test(s.heading)) continue;
		let text: string;
		if (/agent intel|cooperation notes/i.test(s.heading)) {
			// {{Agent Intel|title1=…|text1=…|title2=…}}: each pair becomes its own paragraph.
			const t = templates(s.body, 'Agent Intel')[0] ?? templates(s.body)[0];
			const pairs: string[] = [];
			for (let i = 1; t?.params[`title${i}`]; i++)
				pairs.push(`${wikiPlain(t.params[`title${i}`])}\n${wikiPlain(t.params[`text${i}`] ?? '')}`);
			text = pairs.join('\n\n') || wikiPlain(s.body);
		} else if (/official introduction/i.test(s.heading)) {
			text = wikiPlain(templates(s.body, 'Quote')[0]?.params['1'] ?? s.body);
		} else text = wikiPlain(s.body);
		if (text) out.sections.push({ heading: headingText(s.heading), text });
		if (/^profile$/i.test(s.heading)) out.summary = text.split('\n')[0] ?? '';
	}
	const trust = templates(wikitext, 'Agent Trust')[0];
	if (trust?.params.mainStory) out.facts['Agent story'] = wikiPlain(trust.params.mainStory);
	return out;
}

export interface OutfitRecord {
	id: string;
	name: string;
	agent: string;
	kind: string | null;
	description: string | null;
	obtain: string | null;
	image: string | null;
}

/** An outfit page's {{Outfit Infobox}}. The first gallery image (the portrait) is kept as a file name. */
export function parseOutfit(title: string, wikitext: string): OutfitRecord | null {
	const box = templates(wikitext, 'Outfit Infobox')[0];
	if (!box) return null;
	const image = (box.params.image ?? '').match(/([^\n|<>]+\.(?:png|jpg|webp))/i)?.[1]?.trim() ?? null;
	return {
		id: box.params.id?.trim() || slug(title),
		name: wikiPlain(box.params.title || title),
		agent: wikiPlain(box.params.agent ?? ''),
		kind: box.params.type ? wikiPlain(box.params.type) : null,
		description: box.params.description ? wikiPlain(box.params.description) : null,
		obtain: box.params.obtain ? wikiPlain(box.params.obtain) : null,
		image,
	};
}

export interface StoryRecord {
	title: string;
	kind: string;
	chapter: string | null;
	sort: string | null;
	summary: string | null;
	characters: string[];
}

/** An episode page's {{Episode Infobox}}: type (Phaethon's Story → Main Story), chapter, order and cast. */
export function parseEpisode(title: string, wikitext: string): StoryRecord | null {
	const box = templates(wikitext, 'Episode Infobox')[0];
	if (!box) return null;
	const type = wikiPlain(box.params.type ?? '');
	const kind = /phaethon|main/i.test(type)
		? 'Main Story'
		: /agent/i.test(type)
			? 'Agent Story'
			: type || 'Story';
	const num = ['seasonNum', 'chapterNum', 'epNum'].map((k) => box.params[k]?.trim()).filter(Boolean);
	return {
		title: wikiPlain(box.params.title || title),
		kind,
		chapter: box.params.chapter ? wikiPlain(box.params.chapter) : null,
		sort: num.length ? num.map((n) => (n as string).padStart(2, '0')).join('.') : null,
		summary: box.params.summary ? wikiPlain(box.params.summary) : firstParagraph(wikitext) || null,
		characters: listValue(box.params.characters ?? ''),
	};
}

/** A commission page: its infobox summary and characters when present, else the first paragraph. */
export function parseCommission(title: string, wikitext: string): StoryRecord {
	const box = templates(wikitext).find((t) => /infobox/i.test(t.name));
	return {
		title,
		kind: 'Commission',
		chapter: box?.params.type ? wikiPlain(box.params.type) : null,
		sort: null,
		summary: (box?.params.summary && wikiPlain(box.params.summary)) || firstParagraph(wikitext) || null,
		characters: listValue(box?.params.characters ?? box?.params.client ?? ''),
	};
}

export interface WikiPageRecord {
	summary: string;
	sections: { heading: string; text: string }[];
	facts: Record<string, string>;
}

/** Infobox fields kept as facts on generic pages (factions, terms, systems). */
const FACT_KEYS: Record<string, string> = {
	founder: 'Founder',
	leader: 'Leader',
	members: 'Members',
	bangboo: 'Bangboo',
	affiliation: 'Affiliation',
	region: 'Region',
	type: 'Type',
	type2: 'Type',
	group: 'Group',
};

/**
 * A general page (faction, term, system, activity): the lead paragraph, the first few sections as plain
 * text, and the infobox fields we know. Long pages are cut to `maxSections` so the store stays small.
 */
/** A section heading as plain text: icon and other templates in headings are decoration, so they are dropped. */
export function headingText(heading: string): string {
	return wikiPlain(heading.replace(/\{\{[^{}]*\}\}/g, '')).trim();
}

export function parseGeneric(wikitext: string, maxSections = 6): WikiPageRecord {
	const box = templates(wikitext).find((t) => /infobox/i.test(t.name));
	const facts: Record<string, string> = {};
	for (const [k, label] of Object.entries(FACT_KEYS)) {
		const v = box?.params[k];
		if (v && wikiPlain(v))
			facts[label] = facts[label] ? `${facts[label]}, ${wikiPlain(v)}` : wikiPlain(v).replace(/;\s*/g, ', ');
	}
	const out: { heading: string; text: string }[] = [];
	for (const s of sections(wikitext)) {
		if (!s.heading || LORE_SKIP.test(s.heading) || /history|trivia|dialogue/i.test(s.heading)) continue;
		const text = wikiPlain(s.body);
		if (text.length > 20) out.push({ heading: headingText(s.heading), text: text.slice(0, 4000) });
		if (out.length >= maxSections) break;
	}
	return { summary: firstParagraph(wikitext), sections: out, facts };
}

export interface ActivityRecord {
	id: string;
	name: string;
	kind: string;
	reset: string | null;
	facts: string[];
	mode: string | null;
}

/** The game modes the Activities page lists: wiki page, our id, kind, and the endgame/usage key if any. */
export const ACTIVITY_PAGES: { title: string; id: string; kind: string; mode: string | null }[] = [
	{ title: 'Shiyu Defense', id: 'shiyu', kind: 'Endgame', mode: 'shiyu' },
	{ title: 'Deadly Assault', id: 'deadly-assault', kind: 'Endgame', mode: 'deadly-assault' },
	{ title: 'Hollow Zero', id: 'hollow-zero', kind: 'Permanent', mode: null },
	{ title: 'Enigma of the Labyrinth', id: 'labyrinth', kind: 'Permanent · seasonal', mode: null },
	{ title: 'Notorious Hunt', id: 'notorious-hunt', kind: 'Weekly', mode: null },
	{ title: 'Combat Simulation', id: 'combat-simulation', kind: 'Daily', mode: null },
	{ title: 'Expert Challenge', id: 'expert-challenge', kind: 'Daily', mode: null },
	{ title: 'Routine Cleanup', id: 'routine-cleanup', kind: 'Daily', mode: null },
];

/**
 * A mode's page → what it is and when it resets. Facts are the lead sentences plus the bold rule headings
 * ("[Lineup Lock and Reset]") the wiki uses; the reset sentence is found by its wording.
 */
export function parseActivity(meta: (typeof ACTIVITY_PAGES)[number], wikitext: string): ActivityRecord {
	const lead = firstParagraph(wikitext);
	const all = wikiPlain(wikitext.replace(/\{\{[^{}]*Tabs[^{}]*\}\}/g, ''));
	const sentences = all.split(/(?<=[.!?])\s+/).map((s) => s.trim());
	const reset =
		sentences.find(
			(s) => /(refresh|reset)(es|s)?\b.*\b(every|weekly|daily|two weeks|monday)/i.test(s) && s.length < 220,
		) ?? null;
	// Top-level bullets ("* …", not "** …") from the page's rule and detail sections.
	const bullets = [...wikitext.matchAll(/^\*(?!\*)\s*(.+)$/gm)].map((m) => wikiPlain(m[1] ?? ''));
	const rules = [...wikitext.matchAll(/'''\[([^\]]+)\]'''<br \/>([^\n]+)/g)].map(
		(m) => `${m[1]}: ${wikiPlain(m[2] ?? '')}`,
	);
	const facts = [lead, ...rules, ...bullets]
		.map((f) => f.replace(/\s+/g, ' ').trim())
		.filter((f) => f.length > 10)
		.slice(0, 6);
	return { id: meta.id, name: meta.title, kind: meta.kind, reset, facts, mode: meta.mode };
}

/** Agent page titles on the wiki: the full name when HoYoWiki has one ("Ellen Joe"), else the short name. */
export const agentTitle = (c: { name: string; kit?: { fullName?: string } | null }) =>
	c.kit?.fullName || c.name;

/** Names (from infobox cast lists) → known agent ids, dropping NPCs. */
export function agentIds(names: string[], known: Named[]): string[] {
	return [...new Set(names.flatMap((n) => matchName(n, known)?.id ?? []))];
}

// ── Achievements (Phase 9D, optional feature) ──

export interface AchievementRecord {
	id: string;
	name: string;
	category: string;
	group: string | null;
	description: string | null;
	rank: string | null;
	url: string;
}

/** An achievement page's {{Achievement Infobox}}; pages without one (lists, navboxes) give null. */
export function parseAchievement(title: string, wikitext: string): AchievementRecord | null {
	const box = templates(wikitext, 'Achievement Infobox')[0];
	if (!box) return null;
	const p = box.params;
	const name = wikiPlain(p.title ?? '') || title.replace(/\s*\(Achievement\)$/, '');
	if (!p.id || !p.category) return null;
	return {
		id: p.id.trim(),
		name,
		category: wikiPlain(p.category),
		group: p.group ? wikiPlain(p.group) : null,
		description: p.description ? wikiPlain(p.description) : null,
		rank: p.rank ? wikiPlain(p.rank) : null,
		url: pageUrl(title),
	};
}
