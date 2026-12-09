// Phase 9C jobs: the knowledge hub. Each job is safe to rerun: rows are upserted by their natural keys, and
// wiki pages are only fetched again when their revision id changed.
//   wiki     — agent lore and voice lines, outfits, story, factions, game modes, systems/terms/NPCs (Fandom)
//   articles — zzz-build news: headline, share summary, date, image, link; embedded videos; how-to links
//   videos   — the latest uploads of the YouTube channels people chose (News → Channels), through the
//              YouTube Data API when YOUTUBE_API_KEY is set (the public feeds are disallowed by robots.txt)
//   reviews  — review links per agent (Prydwen and zzz-build pages; nothing is fetched)
//   guides-ai — "How to play" and team rotation drafts when AI assist is on (admins approve them)
//   search   — rebuilds the full-text index the Search page and the Ask tools read
import {
	ACTIVITY_PAGES,
	agentIds,
	agentTitle,
	categoryMembers,
	channelIdFrom,
	fetchArticles,
	fetchChannel,
	matchName,
	pagesWikitext,
	pageUrl,
	parseActivity,
	parseCommission,
	parseEpisode,
	parseGeneric,
	parseLore,
	parseOutfit,
	parseVoiceLines,
	prydwenUrl,
	revisionIds,
	zzzBuildAgentUrl,
} from '@gp/adapter-zzz';
import {
	AGENT_GUIDE_KEY,
	AiDisabled,
	type AiProvider,
	agentGuidePrompt,
	EVENT_GUIDE_KEY,
	EVENT_SYSTEM,
	eventPrompt,
	GUIDE_SYSTEM,
	hashOf,
	INVEST_SYSTEM,
	investPrompt,
	parseInvest,
	providerFor,
	ROTATION_SYSTEM,
	rotationPrompt,
} from '@gp/ai';
import { type Db, t } from '@gp/db';
import { and, eq, sql } from 'drizzle-orm';
import { log } from './log';

const GAME = 'zzz';
const nowIso = () => new Date().toISOString();

/** The fetch functions the wiki job uses; tests pass fixture-backed ones. */
export interface WikiDeps {
	categoryMembers: typeof categoryMembers;
	revisionIds: typeof revisionIds;
	pagesWikitext: typeof pagesWikitext;
}
const REAL: WikiDeps = { categoryMembers, revisionIds, pagesWikitext };

/** Caps per run, so a first sync spreads over a few runs instead of one long burst (env overrides). */
const cap = (name: string, def: number) => Number(process.env[name] ?? def);

/** Known agents for name matching (short and full names). */
function known(db: Db) {
	return db
		.select()
		.from(t.characters)
		.where(eq(t.characters.game, GAME))
		.all()
		.map((c) => ({ ...c, ...(c.kit?.fullName ? { fullName: c.kit.fullName } : {}) }));
}

/** Titles whose revision changed since we stored them (by wiki_pages.revid), within `max`. */
async function changed(
	db: Db,
	deps: WikiDeps,
	titles: string[],
	max: number,
	kind?: string,
): Promise<{ title: string; revid: number }[]> {
	const revs = await deps.revisionIds(titles);
	// A page stored under another kind (an activity page also listed as a game system) still counts as new.
	const stored = new Map(
		db
			.select({ title: t.wikiPages.title, revid: t.wikiPages.revid, kind: t.wikiPages.kind })
			.from(t.wikiPages)
			.where(eq(t.wikiPages.game, GAME))
			.all()
			.filter((r) => !kind || r.kind === kind)
			.map((r) => [r.title, r.revid]),
	);
	return [...revs]
		.filter(([title, revid]) => stored.get(title) !== revid)
		.slice(0, max)
		.map(([title, revid]) => ({ title, revid }));
}

/** Stores a page row (also used as the "seen at this revision" marker for voice-over and story pages). */
function putPage(
	db: Db,
	row: {
		title: string;
		kind: string;
		subjectId?: string | null;
		summary?: string | null;
		sections?: { heading: string; text: string }[];
		facts?: Record<string, string>;
		revid: number;
	},
) {
	const values = {
		game: GAME,
		title: row.title,
		kind: row.kind,
		subjectId: row.subjectId ?? null,
		summary: row.summary ?? null,
		sections: row.sections ?? [],
		facts: row.facts ?? {},
		revid: row.revid,
		url: pageUrl(row.title),
		updatedAt: nowIso(),
	};
	db.insert(t.wikiPages)
		.values(values)
		.onConflictDoUpdate({ target: [t.wikiPages.game, t.wikiPages.title], set: values })
		.run();
}

/** Fetches the changed pages among `titles` and hands each to `use`. */
async function eachChanged(
	db: Db,
	deps: WikiDeps,
	titles: string[],
	max: number,
	use: (p: { title: string; revid: number; text: string }) => void,
	kind?: string,
) {
	const todo = await changed(db, deps, titles, max, kind);
	const pages = await deps.pagesWikitext(todo.map((x) => x.title));
	for (const p of pages) {
		try {
			use(p);
		} catch (e) {
			log({ level: 'warn', where: 'wiki', page: p.title, error: String(e) });
		}
	}
	return pages.length;
}

export async function wikiJob(db: Db, params: Record<string, string> = {}, deps: WikiDeps = REAL) {
	// The ZZZ Fandom wiki can be switched off entirely (see docs/sources.md on its robots.txt).
	if (process.env.GP_WIKI === 'off') return { skipped: 'GP_WIKI=off' };
	const only = params.only ? new Set(params.only.split(',')) : null;
	const want = (k: string) => !only || only.has(k);
	const chars = known(db);
	const result: Record<string, number> = {};

	// Agent lore and voice lines: "<Full Name>/Lore" and "<Full Name>/Voice-Overs".
	if (want('agents')) {
		const byTitle = new Map(chars.map((c) => [agentTitle(c), c]));
		result.lore = await eachChanged(
			db,
			deps,
			[...byTitle.keys()].map((n) => `${n}/Lore`),
			cap('GP_WIKI_MAX_AGENTS', 80),
			(p) => {
				const c = byTitle.get(p.title.replace(/\/Lore$/, ''));
				if (!c) return;
				const lore = parseLore(p.text);
				putPage(db, {
					title: p.title,
					kind: 'lore',
					subjectId: c.id,
					summary: lore.summary,
					sections: lore.sections,
					facts: lore.facts,
					revid: p.revid,
				});
			},
		);
		result.voice = await eachChanged(
			db,
			deps,
			[...byTitle.keys()].map((n) => `${n}/Voice-Overs`),
			cap('GP_WIKI_MAX_AGENTS', 80),
			(p) => {
				const c = byTitle.get(p.title.replace(/\/Voice-Overs$/, ''));
				if (!c) return;
				const lines = parseVoiceLines(p.text);
				db.delete(t.voiceLines)
					.where(and(eq(t.voiceLines.game, GAME), eq(t.voiceLines.characterId, c.id)))
					.run();
				for (const l of lines)
					db.insert(t.voiceLines)
						.values({
							game: GAME,
							characterId: c.id,
							key: l.key,
							group: l.group,
							title: l.title,
							text: l.text,
							audio: null,
							sort: l.sort,
							url: pageUrl(p.title),
						})
						.run();
				putPage(db, {
					title: p.title,
					kind: 'voice',
					subjectId: c.id,
					summary: `${lines.length} voice lines`,
					revid: p.revid,
				});
			},
		);
	}

	// Outfits.
	if (want('outfits')) {
		const titles = await deps.categoryMembers('Outfits', cap('GP_WIKI_MAX_OUTFITS', 400));
		result.outfits = await eachChanged(db, deps, titles, cap('GP_WIKI_MAX_OUTFITS', 400), (p) => {
			const o = parseOutfit(p.title, p.text);
			if (!o) return;
			const row = {
				game: GAME,
				id: o.id,
				characterId: matchName(o.agent, chars)?.id ?? null,
				name: o.name,
				kind: o.kind,
				description: o.description,
				obtain: o.obtain,
				image: o.image,
				url: pageUrl(p.title),
			};
			db.insert(t.outfits)
				.values(row)
				.onConflictDoUpdate({ target: [t.outfits.game, t.outfits.id], set: row })
				.run();
			putPage(db, {
				title: p.title,
				kind: 'outfit',
				subjectId: row.characterId,
				summary: o.description,
				revid: p.revid,
			});
		});
	}

	// Story: main story episodes, agent stories, commissions.
	if (want('story')) {
		let n = 0;
		for (const [cat, parse] of [
			['Episodes', parseEpisode],
			['Agent_Story_Episodes', parseEpisode],
			['Commissions', (title: string, text: string) => parseCommission(title, text)],
		] as const) {
			const titles = await deps.categoryMembers(cat, cap('GP_WIKI_MAX_STORY', 400));
			n += await eachChanged(db, deps, titles, cap('GP_WIKI_MAX_STORY', 400), (p) => {
				const s = parse(p.title, p.text);
				if (!s) return;
				const row = {
					game: GAME,
					id: p.title,
					kind: cat === 'Agent_Story_Episodes' ? 'Agent Story' : s.kind,
					title: s.title,
					chapter: s.chapter,
					sort: s.sort,
					summary: s.summary,
					characters: agentIds(s.characters, chars),
					url: pageUrl(p.title),
				};
				db.insert(t.story)
					.values(row)
					.onConflictDoUpdate({ target: [t.story.game, t.story.id], set: row })
					.run();
				putPage(db, { title: p.title, kind: 'story', summary: s.summary, revid: p.revid });
			});
		}
		result.story = n;
	}

	// Factions, systems, terms and NPCs: lead paragraph, a few sections and infobox facts.
	if (want('pages')) {
		let n = 0;
		for (const [cat, kind, max] of [
			['Factions', 'faction', 150],
			['Game_Systems', 'system', 300],
			['Terminology', 'term', 300],
			['NPCs', 'npc', 300],
		] as const) {
			// Activity and basics pages are stored by their own steps below.
			const own = new Set([...ACTIVITY_PAGES.map((a) => a.title), ...BASIC_PAGES.map((b) => b.title)]);
			const titles = (await deps.categoryMembers(cat, max)).filter((x) => !own.has(x));
			n += await eachChanged(db, deps, titles, max, (p) => {
				const g = parseGeneric(p.text, kind === 'faction' || kind === 'system' ? 6 : 2);
				putPage(db, {
					title: p.title,
					kind,
					summary: g.summary,
					sections: g.sections,
					facts: g.facts,
					revid: p.revid,
				});
			});
		}
		result.pages = n;
	}

	// Game modes for the Activities page.
	if (want('activities')) {
		result.activities = await eachChanged(
			db,
			deps,
			ACTIVITY_PAGES.map((a) => a.title),
			50,
			(p) => {
				const meta = ACTIVITY_PAGES.find((a) => a.title === p.title);
				if (!meta) return;
				const a = parseActivity(meta, p.text);
				const row = {
					game: GAME,
					id: a.id,
					name: a.name,
					kind: a.kind,
					reset: a.reset,
					rewards: null,
					facts: a.facts,
					mode: a.mode,
					url: pageUrl(p.title),
				};
				db.insert(t.activities)
					.values(row)
					.onConflictDoUpdate({
						target: [t.activities.game, t.activities.id],
						set: { ...row, rewards: sql`${t.activities.rewards}` },
					})
					.run();
				const g = parseGeneric(p.text, 4);
				putPage(db, {
					title: p.title,
					kind: 'activity',
					summary: g.summary,
					sections: g.sections,
					facts: g.facts,
					revid: p.revid,
				});
			},
			'activity',
		);
	}

	// Event pages for the event guides (Phase 9D.5): every event still running (or ended this week), by name.
	if (want('events')) {
		const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
		const live = db
			.select({ id: t.events.id, name: t.events.name, endAt: t.events.endAt })
			.from(t.events)
			.where(eq(t.events.game, GAME))
			.all()
			.filter((e) => e.endAt >= since);
		const byTitle = new Map(live.map((e) => [e.name.replace(/["“”]/g, '').trim(), e.id]));
		result.events = await eachChanged(
			db,
			deps,
			[...byTitle.keys()],
			60,
			(p) => {
				const g = parseGeneric(p.text, 6);
				putPage(db, {
					title: p.title,
					kind: 'event',
					subjectId: byTitle.get(p.title) ?? null,
					summary: g.summary,
					sections: g.sections,
					facts: g.facts,
					revid: p.revid,
				});
			},
			'event',
		);
	}

	// Wiki guides on the Guides page: the system pages a new player needs, linked with attribution.
	if (want('guides')) {
		for (const g of BASIC_PAGES)
			upsertGuide(db, {
				category: 'basics',
				label: 'SYSTEM',
				title: g.label,
				status: 'wiki',
				subjects: [g.title],
				url: pageUrl(g.title),
				sourceKey: `wiki:${g.title}`,
			});
		for (const a of ACTIVITY_PAGES)
			upsertGuide(db, {
				category: 'activities',
				label: a.kind.split(' ')[0]?.toUpperCase() ?? 'MODE',
				title: `${a.title} basics`,
				status: 'wiki',
				subjects: [a.id],
				url: pageUrl(a.title),
				sourceKey: `wiki:${a.title}`,
			});
		// The fetch for these pages happens with "pages"/"activities"; make sure the basics are present too.
		await eachChanged(
			db,
			deps,
			BASIC_PAGES.map((g) => g.title),
			20,
			(p) => {
				const g = parseGeneric(p.text, 6);
				putPage(db, {
					title: p.title,
					kind: 'system',
					summary: g.summary,
					sections: g.sections,
					facts: g.facts,
					revid: p.revid,
				});
			},
			'system',
		);
	}
	return result;
}

/** System pages listed under Guides → Basics (the wiki's titles and our card labels). */
export const BASIC_PAGES = [
	{ title: 'Attribute Anomaly', label: 'Anomaly, Disorder and Vortex explained' },
	{ title: 'Drive Disc', label: 'Drive Discs: sets, main stats and sub-stats' },
	{ title: 'Signal Search', label: 'Pity, the 50/50 and W-Engine channels' },
	{ title: 'Daze', label: 'Daze and Stun' },
];

interface GuideInput {
	category: string;
	label: string;
	title: string;
	status: string;
	subjects?: string[];
	body?: string | null;
	url?: string | null;
	sourceKey: string;
	model?: string | null;
	sourceHash?: string | null;
}

/**
 * Inserts or updates a synced guide by its source key. A guide an admin approved keeps its status and body
 * when its source runs again (a new draft never overwrites an approved one).
 */
export function upsertGuide(db: Db, g: GuideInput) {
	const now = nowIso();
	const prev = db
		.select()
		.from(t.guides)
		.where(and(eq(t.guides.game, GAME), eq(t.guides.sourceKey, g.sourceKey)))
		.get();
	if (prev && prev.status === 'approved' && g.status === 'draft') return prev.id;
	if (prev) {
		db.update(t.guides)
			.set({
				category: g.category,
				label: g.label,
				title: g.title,
				status: g.status,
				subjects: g.subjects ?? [],
				body: g.body ?? null,
				url: g.url ?? null,
				model: g.model ?? null,
				sourceHash: g.sourceHash ?? null,
				updatedAt: now,
			})
			.where(eq(t.guides.id, prev.id))
			.run();
		return prev.id;
	}
	return Number(
		db
			.insert(t.guides)
			.values({
				game: GAME,
				category: g.category,
				label: g.label,
				title: g.title,
				status: g.status,
				subjects: g.subjects ?? [],
				body: g.body ?? null,
				url: g.url ?? null,
				sourceKey: g.sourceKey,
				model: g.model ?? null,
				sourceHash: g.sourceHash ?? null,
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: t.guides.id })
			.get().id,
	);
}

/** Agent ids whose name appears in a title ("Robin ZZZ: Kit…", "Sunbringer review"). */
export function mentions(title: string, chars: { id: string; name: string }[]): string[] {
	const words = ` ${title.toLowerCase().replace(/[^a-z0-9&' ]+/g, ' ')} `;
	return chars
		.filter((c) => c.name.length > 2 && words.includes(` ${c.name.toLowerCase()} `))
		.map((c) => c.id);
}

/** zzz-build news → articles, their embedded videos → media, their how-to → an external guide. */
export async function articlesJob(db: Db, _p: Record<string, string> = {}, fetch = fetchArticles) {
	const chars = known(db);
	const list = await fetch(cap('GP_ARTICLES_MAX', 20));
	for (const a of list) {
		const ids = mentions(a.title, chars);
		const row = {
			game: GAME,
			id: a.url,
			source: 'zzz-build',
			title: a.title,
			summary: a.summary,
			publishedAt: a.publishedAt,
			image: a.image,
			url: a.url,
			mentions: ids,
		};
		db.insert(t.articles)
			.values(row)
			.onConflictDoUpdate({ target: [t.articles.game, t.articles.id], set: row })
			.run();
		for (const v of a.videos)
			putVideo(
				db,
				{
					id: v.id,
					title: v.title,
					channel: v.channel,
					channelId: channelIdFrom(v.channelUrl ?? ''),
					publishedAt: v.publishedAt,
					thumb: v.thumb,
					url: v.url,
				},
				chars,
			);
		if (a.howTo)
			upsertGuide(db, {
				category: 'agents',
				label: 'HOW TO PLAY',
				title: a.howTo,
				status: 'external',
				subjects: mentions(a.howTo, chars),
				url: a.url,
				sourceKey: `zzz-build:${a.url}`,
			});
	}
	return { articles: list.length };
}

function putVideo(
	db: Db,
	v: {
		id: string;
		title: string;
		channel: string | null;
		channelId: string | null;
		publishedAt: string | null;
		thumb: string | null;
		url: string;
	},
	chars: { id: string; name: string }[],
	kind = 'video',
) {
	const row = {
		game: GAME,
		id: `youtube:${v.id}`,
		kind,
		title: v.title,
		channel: v.channel,
		channelId: v.channelId,
		publishedAt: v.publishedAt,
		thumb: v.thumb,
		url: v.url,
		mentions: mentions(v.title, chars),
	};
	db.insert(t.media)
		.values(row)
		.onConflictDoUpdate({ target: [t.media.game, t.media.id], set: row })
		.run();
}

/** The official ZZZ channel (English, @ZZZ_Official); always followed so the feed has official trailers. */
export const OFFICIAL_CHANNELS = (process.env.GP_YOUTUBE_OFFICIAL ?? 'UC2SpC8rL9LaeQriE4YNdyzA')
	.split(',')
	.filter(Boolean);

/** Every channel id any profile chose (settings.videoChannels), plus the official channel. */
export function chosenChannels(db: Db): { id: string; official: boolean }[] {
	const ids = new Set<string>();
	for (const p of db.select({ s: t.profiles.settings }).from(t.profiles).all()) {
		for (const c of (p.s as { videoChannels?: { id: string }[] } | null)?.videoChannels ?? [])
			if (c.id) ids.add(c.id);
	}
	return [
		...OFFICIAL_CHANNELS.map((id) => ({ id, official: true })),
		...[...ids].filter((id) => !OFFICIAL_CHANNELS.includes(id)).map((id) => ({ id, official: false })),
	];
}

export async function videosJob(
	db: Db,
	_p: Record<string, string> = {},
	fetch = fetchChannel,
	key = process.env.YOUTUBE_API_KEY ?? '',
) {
	// The YouTube Data API is the only way we read channels (robots.txt disallows the public feeds).
	if (!key) return { skipped: 'Set YOUTUBE_API_KEY to follow channels' };
	const chars = known(db);
	let n = 0;
	for (const ch of chosenChannels(db)) {
		try {
			for (const v of await fetch(ch.id, key)) {
				putVideo(db, v, chars, ch.official ? 'official' : 'video');
				n++;
			}
		} catch (e) {
			log({ level: 'warn', where: 'videos', channel: ch.id, error: String(e) });
		}
	}
	return { videos: n };
}

/** Review links per released agent: Prydwen (link only) and zzz-build's build page. */
export function reviewsJob(db: Db) {
	let n = 0;
	for (const c of known(db).filter((x) => x.released)) {
		for (const r of [
			{ source: 'prydwen', title: `Prydwen review of ${c.name}`, url: prydwenUrl(c.name) },
			{ source: 'zzz-build', title: `zzz-build guide for ${c.name}`, url: zzzBuildAgentUrl(c.name) },
		]) {
			db.insert(t.reviews)
				.values({ game: GAME, characterId: c.id, ...r })
				.onConflictDoNothing()
				.run();
			n++;
		}
	}
	return Promise.resolve({ links: n });
}

/** At most this many drafts per run (each is one model call). */
export const GUIDES_PER_RUN = 6;

/**
 * Guide drafts when AI assist is on: "How to play" for agents whose kit changed since their last draft
 * (wanted and owned agents first), then rotations for each profile's best teams. Approved guides stay.
 */
export async function guidesAiJob(
	db: Db,
	params: Record<string, string> = {},
	provider: AiProvider = providerFor(db, 'small'),
) {
	if (provider.id === 'off') return { skipped: 'AI assist is off' };
	const chars = known(db);
	const first = new Set([
		...db
			.select({ id: t.wishlist.characterId })
			.from(t.wishlist)
			.all()
			.map((w) => w.id),
		...db
			.select({ id: t.roster.characterId })
			.from(t.roster)
			.all()
			.map((r) => r.id),
	]);
	const order = [...chars].sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)));
	let made = 0;
	try {
		for (const c of order) {
			if (made >= GUIDES_PER_RUN) break;
			if (params.ids && !params.ids.split(',').includes(c.id)) continue;
			if (!c.kit?.skills?.length) continue;
			const key = AGENT_GUIDE_KEY(c.id);
			const hash = hashOf(c.kit);
			const prev = db
				.select()
				.from(t.guides)
				.where(and(eq(t.guides.game, GAME), eq(t.guides.sourceKey, key)))
				.get();
			if (prev && (prev.status === 'approved' || prev.sourceHash === hash)) continue;
			const reply = await provider.chat({
				system: GUIDE_SYSTEM,
				messages: [
					{
						role: 'user',
						content: agentGuidePrompt({
							id: c.id,
							name: c.name,
							role: c.role,
							attribute: c.attribute,
							faction: c.faction,
							kit: c.kit,
						}),
					},
				],
				maxTokens: 700,
			});
			upsertGuide(db, {
				category: 'agents',
				label: 'HOW TO PLAY',
				title: `How to play ${c.name}`,
				status: 'draft',
				subjects: [c.id],
				body: reply.text.trim(),
				sourceKey: key,
				model: reply.model,
				sourceHash: hash,
			});
			made++;
		}
		// Event stage notes (9D.5): one draft per event that has a wiki page, redone when the page changes.
		for (const page of db
			.select()
			.from(t.wikiPages)
			.where(and(eq(t.wikiPages.game, GAME), eq(t.wikiPages.kind, 'event')))
			.all()) {
			if (made >= GUIDES_PER_RUN || !page.subjectId || !page.sections.length) continue;
			const ev = db
				.select()
				.from(t.events)
				.where(and(eq(t.events.game, GAME), eq(t.events.id, page.subjectId)))
				.get();
			if (!ev || ev.endAt < new Date().toISOString()) continue;
			const key = EVENT_GUIDE_KEY(ev.id);
			const hash = hashOf({ revid: page.revid, req: ev.requirements });
			const prev = db
				.select()
				.from(t.guides)
				.where(and(eq(t.guides.game, GAME), eq(t.guides.sourceKey, key)))
				.get();
			if (prev && (prev.status === 'approved' || prev.sourceHash === hash)) continue;
			const reply = await provider.chat({
				system: EVENT_SYSTEM,
				messages: [
					{
						role: 'user',
						content: eventPrompt({
							name: ev.name,
							requirements: ev.requirements,
							summary: page.summary,
							sections: page.sections,
						}),
					},
				],
				maxTokens: 400,
			});
			upsertGuide(db, {
				category: 'events',
				label: 'STAGE NOTES',
				title: `${ev.name}: stage notes`,
				status: 'draft',
				subjects: [ev.id],
				body: reply.text.trim(),
				sourceKey: key,
				model: reply.model,
				sourceHash: hash,
			});
			made++;
		}
		// Investment values (9C.5): proposals for agents that have none yet, reviewed on the Guides page.
		const valued = new Set(
			db
				.select({ id: t.investmentValues.characterId })
				.from(t.investmentValues)
				.where(eq(t.investmentValues.game, GAME))
				.all()
				.map((v) => v.id),
		);
		const sigs = new Map(
			db
				.select({ for: t.weapons.signatureFor, name: t.weapons.name })
				.from(t.weapons)
				.where(eq(t.weapons.game, GAME))
				.all()
				.map((w) => [w.for ?? '', w.name]),
		);
		for (const c of order) {
			if (made >= GUIDES_PER_RUN) break;
			if (valued.has(c.id) || !c.kit?.mindscapes?.length) continue;
			if (params.ids && !params.ids.split(',').includes(c.id)) continue;
			const reply = await provider.chat({
				system: INVEST_SYSTEM,
				messages: [
					{
						role: 'user',
						content: investPrompt(
							{
								id: c.id,
								name: c.name,
								role: c.role,
								attribute: c.attribute,
								faction: c.faction,
								kit: c.kit,
							},
							sigs.get(c.id) ?? null,
						),
					},
				],
				maxTokens: 600,
			});
			for (const p of parseInvest(reply.text))
				db.insert(t.investmentValues)
					.values({
						game: GAME,
						characterId: c.id,
						investment: p.investment,
						gain: p.gain,
						why: p.why,
						source: `ai:${reply.model}`,
						status: 'proposed',
					})
					.onConflictDoNothing()
					.run();
			made++;
		}
		// Rotations for the best owned teams of every profile (the engine's team cache), until the cap.
		const caches = db
			.select()
			.from(t.engineCache)
			.where(and(eq(t.engineCache.kind, 'teams'), eq(t.engineCache.key, 'owned')))
			.all();
		const teams = caches.flatMap((r) =>
			(
				(r.data ?? []) as {
					ids: string[];
					total: number;
					aaActive: string[];
					lead?: { why: string };
					clashes: { why: string }[];
				}[]
			).slice(0, 3),
		);
		const byId = new Map(chars.map((c) => [c.id, c]));
		for (const tm of teams) {
			if (made >= GUIDES_PER_RUN) break;
			const key = `rotation:${[...tm.ids].sort().join('+')}`;
			const prev = db
				.select()
				.from(t.guides)
				.where(and(eq(t.guides.game, GAME), eq(t.guides.sourceKey, key)))
				.get();
			if (prev) continue;
			const members = tm.ids.map((id) => byId.get(id)).filter((c): c is NonNullable<typeof c> => !!c);
			if (members.length !== 3) continue;
			const reply = await provider.chat({
				system: ROTATION_SYSTEM,
				messages: [
					{
						role: 'user',
						content: rotationPrompt({
							members: members.map((m) => ({
								name: m.name,
								role: m.role,
								attribute: m.attributeVariant ?? m.attribute,
								aa: m.kit?.additionalAbility ?? null,
								aaOn: tm.aaActive.includes(m.id),
							})),
							lead: tm.lead?.why ?? null,
							clashes: tm.clashes.map((c) => c.why),
						}),
					},
				],
				maxTokens: 500,
			});
			upsertGuide(db, {
				category: 'teams',
				label: 'ROTATION',
				title: `${members.map((m) => m.name).join(' · ')} rotation`,
				status: 'draft',
				subjects: tm.ids,
				body: reply.text.trim(),
				sourceKey: key,
				model: reply.model,
			});
			made++;
		}
	} catch (e) {
		if (e instanceof AiDisabled) return { skipped: e.message, made };
		throw e;
	}
	return { made };
}

/** Rebuilds the full-text index for ZZZ from everything the app stores. */
export function searchJob(db: Db) {
	const rows: { kind: string; ref: string; title: string; body: string; url: string }[] = [];
	const chars = db.select().from(t.characters).where(eq(t.characters.game, GAME)).all();
	for (const c of chars)
		rows.push({
			kind: 'agent',
			ref: c.id,
			title: c.name,
			body: [c.kit?.fullName, c.attribute, c.attributeVariant, c.role, c.faction, c.kit?.additionalAbility]
				.filter(Boolean)
				.join(' · '),
			url: `agent/${c.id}`,
		});
	for (const w of db.select().from(t.weapons).where(eq(t.weapons.game, GAME)).all())
		rows.push({
			kind: 'weapon',
			ref: w.id,
			title: w.name,
			body: [w.role, w.effectName, w.effect].filter(Boolean).join(' · '),
			url: `database/weapons/${w.id}`,
		});
	for (const c of db.select().from(t.catalog).where(eq(t.catalog.game, GAME)).all())
		rows.push({
			kind: c.kind,
			ref: c.id,
			title: c.name,
			body: JSON.stringify(c.data ?? {})
				.replace(/["{}[\]]/g, ' ')
				.slice(0, 2000),
			// Tabs are plural except Bangboo: disc → discs, material → materials, enemy → enemies.
			url: `database/${{ disc: 'discs', material: 'materials', enemy: 'enemies', bangboo: 'bangboo' }[c.kind] ?? c.kind}/${c.id}`,
		});
	// HoYoWiki's generic menus (Phase 9D): systems and NPCs & lore tabs, ids prefixed "hw-".
	for (const e of db.select().from(t.wikiEntries).where(eq(t.wikiEntries.game, GAME)).all())
		rows.push({
			kind: e.grp === 'lore' ? 'lore' : 'system',
			ref: `hw-${e.entryId}`,
			title: e.name,
			body: [e.kind, ...e.fields.map((f) => `${f.key}: ${f.value}`), ...e.sections.map((x) => x.text)]
				.join('\n')
				.slice(0, 8000),
			url: `database/${e.grp}/hw-${e.entryId}`,
		});
	const name = new Map(chars.map((c) => [c.id, c.name]));
	for (const p of db.select().from(t.wikiPages).where(eq(t.wikiPages.game, GAME)).all()) {
		if (p.kind === 'voice' || p.kind === 'story') continue;
		rows.push({
			kind: p.kind,
			ref: p.title,
			title: p.kind === 'lore' ? `${name.get(p.subjectId ?? '') ?? p.title} — lore` : p.title,
			body: [p.summary, ...p.sections.map((s) => `${s.heading}: ${s.text}`)].join('\n').slice(0, 8000),
			url: p.kind === 'lore' ? `agent/${p.subjectId}?tab=lore` : `wiki/${encodeURIComponent(p.title)}`,
		});
	}
	for (const s of db.select().from(t.story).where(eq(t.story.game, GAME)).all())
		rows.push({
			kind: 'story',
			ref: s.id,
			title: s.title,
			body: [s.kind, s.chapter, s.summary, s.characters.map((id) => name.get(id)).join(', ')]
				.filter(Boolean)
				.join(' · '),
			url: `database/${s.kind === 'Commission' ? 'missions' : 'story'}/${encodeURIComponent(s.id.replace(/\//g, '~'))}`,
		});
	for (const v of db.select().from(t.voiceLines).where(eq(t.voiceLines.game, GAME)).all())
		rows.push({
			kind: 'voice',
			ref: `${v.characterId}:${v.key}`,
			title: `${name.get(v.characterId) ?? ''}: ${v.title}`,
			body: v.text,
			url: `agent/${v.characterId}?tab=voice`,
		});
	for (const a of db.select().from(t.articles).where(eq(t.articles.game, GAME)).all())
		rows.push({ kind: 'news', ref: a.id, title: a.title, body: a.summary ?? '', url: a.url });
	for (const n of db.select().from(t.announcements).where(eq(t.announcements.game, GAME)).all())
		rows.push({ kind: 'news', ref: n.postId, title: n.subject, body: n.kind, url: n.provenance.url ?? '' });
	for (const m of db.select().from(t.media).where(eq(t.media.game, GAME)).all())
		rows.push({ kind: 'video', ref: m.id, title: m.title, body: m.channel ?? '', url: m.url });
	for (const g of db.select().from(t.guides).where(eq(t.guides.game, GAME)).all())
		if (g.status !== 'draft')
			rows.push({
				kind: 'guide',
				ref: String(g.id),
				title: g.title,
				body: g.body ?? '',
				url: `guides/${g.id}`,
			});
	for (const e of db.select().from(t.events).where(eq(t.events.game, GAME)).all())
		rows.push({
			kind: 'event',
			ref: e.id,
			title: e.name,
			body: (e.rewardTypes ?? []).join(', '),
			url: `events/${e.id}`, // the event guide (Phase 9D.5)
		});
	for (const a of db.select().from(t.activities).where(eq(t.activities.game, GAME)).all())
		rows.push({
			kind: 'activity',
			ref: a.id,
			title: a.name,
			body: [a.kind, a.reset, ...a.facts].filter(Boolean).join(' · '),
			url: `activities?id=${a.id}`,
		});
	db.transaction((tx) => {
		tx.run(sql`DELETE FROM search_index WHERE game = ${GAME}`);
		for (const r of rows)
			tx.run(
				sql`INSERT INTO search_index (game, kind, ref, title, body, url) VALUES (${GAME}, ${r.kind}, ${r.ref}, ${r.title}, ${r.body}, ${r.url})`,
			);
	});
	return Promise.resolve({ indexed: rows.length });
}
