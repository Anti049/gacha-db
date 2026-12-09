// Source: zzz-build.com. Its pages embed their data as JSON-LD, which we read instead of scraping markup.
// Tiers and usage are community data (confidence 'community'). We keep names, tiers and numbers only —
// never the site's written analysis. Polite: one request every 3 s.
import type { Build, GameEvent, Patch, Source, TierRow, UsageRow } from '@gp/core';
import { getText, HttpError } from '@gp/http';
import { eventId } from './news';
import { matchName, toNumber } from './text';

const SITE = 'https://www.zzz-build.com';
const GAP = 3000;

type LdNode = Record<string, unknown> & { '@type'?: string; itemListElement?: unknown[] };

/** Every JSON-LD node on a page, with @graph containers flattened. Malformed blocks are skipped. */
export function jsonLd(html: string): LdNode[] {
	const nodes: LdNode[] = [];
	for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
		try {
			const j = JSON.parse(m[1] ?? '') as LdNode & { '@graph'?: LdNode[] };
			nodes.push(...(j['@graph'] ?? [j]));
		} catch {
			// One bad block should not hide the others.
		}
	}
	return nodes;
}
const itemList = (html: string) => jsonLd(html).find((n) => n['@type'] === 'ItemList');
type ListItem = { name?: string; url?: string; item?: Record<string, unknown> };
const items = (html: string) => (itemList(html)?.itemListElement ?? []) as ListItem[];

const prov = (path: string) => ({
	source: 'zzz-build',
	fetchedAt: new Date().toISOString(),
	confidence: 'community' as const,
	url: SITE + path,
});

/** The stats date the page states ("Usage data synced 11 Nov 2026"), else its dateModified. */
export function asOfDate(html: string): string {
	const nodes = jsonLd(html);
	for (const n of nodes) {
		const d = String(n.description ?? '').match(/synced (\d{1,2} \w{3} \d{4})/);
		if (d?.[1]) return new Date(`${d[1]} UTC`).toISOString().slice(0, 10);
	}
	const mod = nodes.find((n) => n.dateModified)?.dateModified;
	return mod ? String(mod).slice(0, 10) : new Date().toISOString().slice(0, 10);
}

type KnownChars = { id: string; name: string; fullName?: string }[];

/** "Claret — T0 Crit DPS" → tier row; names that match no known agent are reported. */
export function parseTiers(html: string, known: KnownChars) {
	const asOf = asOfDate(html);
	const records: Patch<TierRow>[] = [];
	const unmatched: string[] = [];
	for (const it of items(html)) {
		const m = it.name?.match(/^(.+?)\s+—\s+(T\d+(?:\.\d+)?)\s+(.+)$/);
		if (!m?.[1] || !m[2] || !m[3]) continue;
		const c = matchName(m[1], known);
		if (!c) {
			unmatched.push(`zzz-build tier: ${m[1]}`);
			continue;
		}
		records.push({
			game: 'zzz',
			characterId: c.id,
			tier: m[2],
			role: m[3],
			asOf,
			provenance: prov('/tier-list'),
		});
	}
	return { records, unmatched };
}

/** "A + B + C (Stage 5-1) — 11.60% appearance" → usage row. Stages are Shiyu; boss names are Deadly Assault. */
export function parseTeams(html: string, known: KnownChars) {
	const asOf = asOfDate(html);
	const records: Patch<UsageRow>[] = [];
	const unmatched: string[] = [];
	for (const it of items(html)) {
		const m = it.name?.match(/^(.+?)\s+\(([^)]+)\)\s+—\s+([\d.]+)% appearance/);
		if (!m?.[1] || !m[2] || !m[3]) continue;
		const ids: string[] = [];
		for (const n of m[1].split(' + ')) {
			const c = matchName(n.trim(), known);
			if (c) ids.push(c.id);
			else unmatched.push(`zzz-build team member: ${n}`);
		}
		if (ids.length !== m[1].split(' + ').length) continue;
		records.push({
			game: 'zzz',
			mode: /^Stage /.test(m[2]) ? 'shiyu' : 'deadly-assault',
			stage: m[2],
			members: ids.sort(),
			appearance: Number(m[3]),
			asOf,
			provenance: prov('/best-teams'),
		});
	}
	return { records, unmatched };
}

/** The events schedule → GameEvent with exact UTC dates (rewards come from the official notices). */
export function parseEvents(html: string): Patch<GameEvent>[] {
	return items(html).flatMap((it) => {
		const e = it.item;
		if (e?.['@type'] !== 'Event' || !e.name || !e.endDate) return [];
		const name = String(e.name).replace(/\s+—\s+.*$/, '');
		return [
			{
				game: 'zzz' as const,
				id: eventId(name),
				name,
				startAt: e.startDate ? new Date(String(e.startDate)).toISOString() : null,
				endAt: new Date(String(e.endDate)).toISOString(),
				rewardTypes: [],
				provenance: prov('/events'),
			},
		];
	});
}

/**
 * An agent's build and materials pages → item names and counts. The FAQ answers name the best W-Engine
 * and disc sets in a fixed sentence shape; we keep only those names.
 */
export function parseBuild(
	buildHtml: string,
	materialsHtml: string,
	characterId: string,
	slugName: string,
): Patch<Build> {
	const faq = jsonLd(buildHtml).find((n) => n['@type'] === 'FAQPage') as
		| { mainEntity?: { name: string; acceptedAnswer?: { text?: string } }[] }
		| undefined;
	const answer = (q: RegExp) => faq?.mainEntity?.find((e) => q.test(e.name))?.acceptedAnswer?.text ?? '';
	const weapon = answer(/best W-Engine/i).match(/ is ([^.]+?)\./)?.[1];
	const discs = answer(/best Drive Disc/i).match(/4-piece (.+?) with 2-piece (.+?)\./);
	const materials = items(materialsHtml).flatMap((it) => {
		const m = it.name?.match(/^(.+?)\s*×([\d,]+)$/);
		return m?.[1] && m[2] ? [{ name: m[1], count: toNumber(m[2]) }] : [];
	});
	// "Disk 4 — CRIT Rate > CRIT DMG; Disk 5 — Wind DMG%; Disk 6 — ATK%."
	const mainStats: Record<string, string[]> = {};
	for (const m of answer(/best main stats/i).matchAll(/Disk (\d)\s*[—-]\s*([^;.]+)/g))
		if (m[1] && m[2]) mainStats[m[1]] = splitPriority(m[2]);
	// "… prioritizes CRIT Rate > CRIT DMG > ATK% > PEN > Flat ATK substats."
	const subs = answer(/substat priority/i).match(/prioritizes (.+?) substats/)?.[1];
	// "Skill upgrade priority for X in Zenless Zone Zero: Core Skill > Basic Attack > …"
	const skills = answer(/skill priority/i)
		.split(':')
		.slice(1)
		.join(':');
	return {
		game: 'zzz',
		characterId,
		...(Object.keys(mainStats).length ? { mainStats } : {}),
		...(subs ? { subPriority: splitPriority(subs) } : {}),
		...(skills.trim() ? { skillPriority: splitPriority(skills) } : {}),
		weapons: weapon ? [weapon] : [],
		discSets: discs?.[1]
			? {
					four: discs[1],
					two: (discs[2] ?? '')
						.split(/,| or /)
						.map((s) => s.trim())
						.filter(Boolean),
				}
			: {},
		materials,
		provenance: prov(`/agents/${slugName}/build`),
	};
}

/** "A > B = C > D." → ["A", "B", "C", "D"] (equal-priority stats keep their order). */
const splitPriority = (s: string) =>
	s
		.replace(/\.$/, '')
		.split(/>|=|,/)
		.map((x) => x.trim())
		.filter(Boolean);

/** Agent page slugs from the tier list's links (they match the site's own URLs, so no guessing). */
export const agentSlugs = (tierHtml: string) =>
	items(tierHtml).flatMap((it) => {
		const name = it.name?.split(' — ')[0];
		const slug = it.url?.match(/\/agents\/([^/]+)\//)?.[1];
		return name && slug ? [{ name, slug }] : [];
	});

const page = (path: string) => getText(SITE + path, { minGapMs: GAP });

export const zzzBuildTiers: Source<TierRow> = {
	id: 'zzz-build',
	cadence: '0 */6 * * *',
	async run(ctx) {
		const html = await page('/tier-list');
		return { ...parseTiers(html, ctx.known.characters), raw: [{ key: 'tier-list', body: html }] };
	},
	parse: (raw, ctx) => parseTiers(raw.need('tier-list'), ctx.known.characters),
};

export const zzzBuildTeams: Source<UsageRow> = {
	id: 'zzz-build',
	cadence: '0 */6 * * *',
	async run(ctx) {
		const html = await page('/best-teams');
		return { ...parseTeams(html, ctx.known.characters), raw: [{ key: 'best-teams', body: html }] };
	},
	parse: (raw, ctx) => parseTeams(raw.need('best-teams'), ctx.known.characters),
};

export const zzzBuildEvents: Source<GameEvent> = {
	id: 'zzz-build',
	cadence: '0 */6 * * *',
	async run() {
		const html = await page('/events');
		return { records: parseEvents(html), raw: [{ key: 'events', body: html }] };
	},
	parse: (raw) => ({ records: parseEvents(raw.need('events')) }),
};

/** Builds for every agent on the tier list: two pages each, so this runs daily. */
export const zzzBuildBuilds: Source<Build> = {
	id: 'zzz-build',
	cadence: '15 5 * * *',
	async run(ctx) {
		const tier = await page('/tier-list');
		const records: Patch<Build>[] = [];
		const unmatched: string[] = [];
		const raw: { key: string; body: string }[] = [];
		for (const { name, slug } of agentSlugs(tier)) {
			const c = matchName(name, ctx.known.characters);
			if (!c) {
				unmatched.push(`zzz-build build: ${name}`);
				continue;
			}
			let build: string;
			let mats: string;
			try {
				build = await page(`/agents/${slug}/build`);
				mats = await page(`/agents/${slug}/materials`);
			} catch (e) {
				// A brand-new agent can be on the tier list before its build page exists: report and go on.
				if (e instanceof HttpError && e.status === 404) {
					unmatched.push(`zzz-build build page missing: ${slug}`);
					continue;
				}
				throw e;
			}
			raw.push({ key: `build:${slug}`, body: build }, { key: `materials:${slug}`, body: mats });
			records.push(parseBuild(build, mats, c.id, slug));
		}
		return { records, raw, unmatched };
	},
	// The agents on the stored tier list whose two pages were stored too.
	parse(raw, ctx) {
		const records: Patch<Build>[] = [];
		const unmatched: string[] = [];
		for (const { name, slug } of agentSlugs(raw.need('tier-list'))) {
			const c = matchName(name, ctx.known.characters);
			const build = raw.get(`build:${slug}`);
			const mats = raw.get(`materials:${slug}`);
			if (!c || build === undefined || mats === undefined) {
				unmatched.push(`zzz-build build: ${name}`);
				continue;
			}
			records.push(parseBuild(build, mats, c.id, slug));
		}
		return { records, unmatched };
	},
};

// ── Phase 9C: zzz-build news articles (headline, share summary, date, image and link only) ──

/** Article URLs from the news index (/patch-notes), newest first as the page lists them. */
export function parseArticleList(html: string): string[] {
	return items(html)
		.map((it) => it.url ?? '')
		.filter((u) => u.startsWith(`${SITE}/news/`));
}

export interface ArticleRecord {
	url: string;
	title: string;
	summary: string | null;
	publishedAt: string | null;
	image: string | null;
	/** Videos the article embeds (creator videos): kept as links in Media & videos. */
	videos: {
		id: string;
		title: string;
		channel: string | null;
		channelUrl: string | null;
		publishedAt: string | null;
		thumb: string | null;
		url: string;
	}[];
	/** The article's how-to (agent guide) name, when it has one: listed as an external guide. */
	howTo: string | null;
}

/**
 * One article page's JSON-LD: the Article node's headline, description (the site's own share summary),
 * publish date and first image; embedded VideoObjects; a HowTo's name. The article body is never read.
 */
export function parseArticle(html: string): ArticleRecord | null {
	const nodes = jsonLd(html);
	const a = nodes.find((n) => n['@type'] === 'Article' || n['@type'] === 'NewsArticle');
	if (!a) return null;
	const img = (Array.isArray(a.image) ? a.image[0] : a.image) as { url?: string } | string | undefined;
	const videos = nodes
		.filter((n) => n['@type'] === 'VideoObject')
		.flatMap((v) => {
			const url = String(v.contentUrl ?? '');
			const id =
				url.match(/[?&]v=([\w-]{6,})/)?.[1] ?? String(v.embedUrl ?? '').match(/embed\/([\w-]{6,})/)?.[1];
			if (!id) return [];
			const creator = v.creator as { name?: string; url?: string } | undefined;
			const thumb = Array.isArray(v.thumbnailUrl) ? v.thumbnailUrl[0] : v.thumbnailUrl;
			return [
				{
					id,
					title: String(v.name ?? ''),
					channel: creator?.name ?? null,
					channelUrl: creator?.url ?? null,
					publishedAt: v.uploadDate ? String(v.uploadDate) : null,
					thumb: thumb ? String(thumb) : null,
					url: `https://www.youtube.com/watch?v=${id}`,
				},
			];
		});
	const how = nodes.find((n) => n['@type'] === 'HowTo');
	return {
		url: String(a.url ?? a.mainEntityOfPage ?? ''),
		title: String(a.headline ?? ''),
		summary: a.description ? String(a.description) : null,
		publishedAt: a.datePublished ? String(a.datePublished) : null,
		image: typeof img === 'string' ? img : (img?.url ?? null),
		videos,
		howTo: how?.name ? String(how.name) : null,
	};
}

/** Fetches the news index and every article on it (one request every 3 s). */
export async function fetchArticles(max = 20): Promise<ArticleRecord[]> {
	const index = await getText(`${SITE}/patch-notes`, { minGapMs: GAP });
	const out: ArticleRecord[] = [];
	for (const url of parseArticleList(index).slice(0, max)) {
		const a = parseArticle(await getText(url, { minGapMs: GAP }));
		if (a) out.push({ ...a, url: a.url || url });
	}
	return out;
}

/** zzz-build's build page for an agent (a review/guide link; nothing is fetched). */
export const zzzBuildAgentUrl = (name: string) =>
	`${SITE}/agents/${name
		.toLowerCase()
		.replace(/&/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')}/build`;
