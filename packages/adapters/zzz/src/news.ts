// Source: HoYoLAB official news for ZZZ (game id 8). One feed yields banners, events, version update
// times and character announcements; the feed is fetched once per run and shared by the four sources.
import type { Announcement, Banner, GameEvent, GameVersion, Patch, Source } from '@gp/core';
import { getText } from '@gp/http';
import {
	CHANNEL_HEADING,
	CHANNEL_POST_VERSION,
	classifySubject,
	FEATURED_AGENT,
	FEATURED_WEAPON,
	NEW_AGENT_LINE,
	PERIOD,
	REWARD,
	UPDATE_START,
	VERSION,
} from './patterns';
import { matchName, slug, toNumber } from './text';

const LIST = 'https://bbs-api-os.hoyolab.com/community/post/wapi/getNewsList?gids=8&page_size=20&type=';
const POST = 'https://bbs-api-os.hoyolab.com/community/post/wapi/getPostFull?read=1&post_id=';
const HEADERS = { 'x-rpc-language': 'en-us' };

/**
 * "Server time" in notices means the player's server. We plan for the America server (UTC−5) unless
 * GP_SERVER_UTC_OFFSET says otherwise (Europe +1, Asia / TW-HK-MO +8).
 */
export const SERVER_OFFSET = Number(process.env.GP_SERVER_UTC_OFFSET ?? -5);

export interface NewsPost {
	postId: string;
	subject: string;
	createdAt: string; // ISO
	text: string; // structured content joined into plain lines
}

const prov = (postId: string) => ({
	source: 'hoyolab-news',
	fetchedAt: new Date().toISOString(),
	confidence: 'official' as const,
	url: `https://www.hoyolab.com/article/${postId}`,
});

/** "2027/01/12 14:59" at a UTC offset in hours → ISO UTC. */
export function toUtc(local: string, offsetHours: number): string {
	const m = local.match(/(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?/);
	if (!m) throw new Error(`Bad date: ${local}`);
	// Missing seconds parse as NaN, so fall back with || rather than ??.
	const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x) || 0) as [
		number,
		number,
		number,
		number,
		number,
		number,
	];
	return new Date(Date.UTC(y, mo - 1, d, h - offsetHours, mi, s)).toISOString();
}
/** The offset a period says it uses: "(server time)" or "(UTC+8)". */
const offsetOf = (zone: string) => (zone === 'server time' ? SERVER_OFFSET : Number(zone.replace('UTC', '')));

/** getPostFull JSON → plain text. Images become empty lines so blocks stay separated. */
export function parsePost(raw: string): NewsPost {
	const p = (
		JSON.parse(raw) as {
			data: {
				post: { post: { post_id: string; subject: string; created_at: number; structured_content: string } };
			};
		}
	).data.post.post;
	const inserts = JSON.parse(p.structured_content || '[]') as { insert: unknown }[];
	const text = inserts.map((i) => (typeof i.insert === 'string' ? i.insert : '\n')).join('');
	return {
		postId: p.post_id,
		subject: p.subject.trim(),
		createdAt: new Date(p.created_at * 1000).toISOString(),
		text,
	};
}

export interface Known {
	characters: { id: string; name: string; fullName?: string }[];
	weapons: { id: string; name: string }[];
}

/** A channel notice → one Banner per channel block. Unknown names keep a `name:` id until Enka lists them. */
export function parseChannels(post: NewsPost, known: Known): Patch<Banner>[] {
	const version = post.subject.match(CHANNEL_POST_VERSION)?.[1] ?? post.text.match(VERSION)?.[1] ?? 'unknown';
	const period = post.text.match(PERIOD);
	if (!period) return [];
	const [, startPart = '', endPart = '', zone = 'server time'] = period;
	const startAt = startPart.startsWith('After') ? null : toUtc(startPart, offsetOf(zone));
	const endAt = toUtc(endPart, offsetOf(zone));
	const lines = post.text.split('\n').map((l) => l.trim());
	const banners: Patch<Banner>[] = [];
	lines.forEach((line, i) => {
		const heading = line.match(CHANNEL_HEADING);
		if (!heading?.[1]) return;
		// The featured line follows the heading within a few lines.
		const body = lines.slice(i + 1, i + 4).join(' ');
		const agent = body.match(FEATURED_AGENT);
		const weapon = body.match(FEATURED_WEAPON);
		const name = agent?.[1] ?? weapon?.[1];
		if (!name) return;
		const id = agent
			? (matchName(name, known.characters)?.id ?? `name:${name}`)
			: (known.weapons.find((w) => w.name === name)?.id ?? `name:${name}`);
		banners.push({
			game: 'zzz',
			id: `${version}:${heading[1]}`,
			channelName: heading[1],
			kind: agent ? 'character' : 'weapon',
			featuredIds: [id],
			featuredA: [], // A ranks are only in the notice images; the user's customised picks win in-game anyway
			startAt,
			endAt,
			// A rerun's featured agent is already released and older than this version.
			isRerun: false,
			version,
			provenance: prov(post.postId),
		});
	});
	return banners;
}

/** A version update notice → the version's update time, plus the new agents it lists. */
export function parseVersionNotice(post: NewsPost): { version?: Patch<GameVersion>; newAgents: string[] } {
	const version = post.subject.match(VERSION)?.[1];
	const start = post.text.match(UPDATE_START);
	const newAgents = [...post.text.matchAll(NEW_AGENT_LINE)].map((m) => m[2] ?? '').filter(Boolean);
	if (!version || !start?.[1] || !start[2]) return { newAgents };
	return {
		version: {
			game: 'zzz',
			version,
			updateAt: toUtc(start[1], offsetOf(start[2])),
			provenance: prov(post.postId),
		},
		newAgents,
	};
}

/** Event names as an id both news and zzz-build produce: quotes and suffixes dropped, slugged. */
export const eventId = (name: string) =>
	slug(
		name
			.replace(/\s*Event Details$/i, '')
			.replace(/\s+—\s+.*$/, '')
			.replace(/["“”]/g, ''),
	);

/** An "… Event Details" post → GameEvent with period, requirements and pull-currency rewards. */
export function parseEventPost(post: NewsPost): Patch<GameEvent> | undefined {
	const period = post.text.match(PERIOD);
	if (!period) return undefined;
	const [, startPart = '', endPart = '', zone = 'server time'] = period;
	const name = post.subject.replace(/\s*Event Details$/i, '').replace(/["“”]/g, '');
	const req = post.text.match(/Requirements\s*\n+([^\n]+)/)?.[1]?.trim();
	const rewards = [...post.text.matchAll(REWARD)];
	const rewardTypes = [
		...new Set(rewards.map((m) => (m[1] === 'Master Tape' ? 'Encrypted Master Tape' : (m[1] ?? '')))),
	];
	const poly = rewards
		.filter((m) => /polychrome/i.test(m[1] ?? ''))
		.reduce((sum, m) => sum + toNumber(m[2] ?? '0'), 0);
	const tapes = rewards
		.filter((m) => /master tape/i.test(m[1] ?? ''))
		.reduce((sum, m) => sum + toNumber(m[2] ?? '0'), 0);
	// Pull value in Polychromes: one Encrypted Master Tape = 160 Polychromes.
	const amount = poly + tapes * 160;
	return {
		game: 'zzz',
		id: eventId(name),
		name,
		startAt: startPart.startsWith('After') ? null : toUtc(startPart, offsetOf(zone)),
		endAt: toUtc(endPart, offsetOf(zone)),
		...(req ? { requirements: req } : {}),
		rewardTypes,
		...(amount > 0 ? { premiumCurrency: { amount, confidence: 'official' as const } } : {}),
		provenance: prov(post.postId),
	};
}

export interface FeedItem {
	postId: string;
	subject: string;
	createdAt: string;
}
/** getNewsList JSON → post ids and subjects. */
export function parseList(raw: string): FeedItem[] {
	const list = (
		JSON.parse(raw) as {
			data: { list: { post: { post_id: string; subject: string; created_at: number } }[] };
		}
	).data.list;
	return list.map((x) => ({
		postId: x.post.post_id,
		subject: x.post.subject.trim(),
		createdAt: new Date(x.post.created_at * 1000).toISOString(),
	}));
}

/** Everything the four news sources need from one pass over the feed. */
export interface Feed {
	posts: NewsPost[];
	items: FeedItem[];
	raw: { key: string; body: string }[];
}

let feedCache: { at: number; feed: Promise<Feed> } | undefined;
/** Fetches the notices list and the full text of every post that matters, at most once per 10 minutes. */
export function loadFeed(): Promise<Feed> {
	if (feedCache && Date.now() - feedCache.at < 10 * 60_000) return feedCache.feed;
	const feed = (async () => {
		const raw: Feed['raw'] = [];
		const items: FeedItem[] = [];
		for (const type of [1, 3]) {
			const body = await getText(LIST + type, { headers: HEADERS });
			raw.push({ key: `list:${type}`, body });
			items.push(...parseList(body));
		}
		const posts: NewsPost[] = [];
		for (const it of items) {
			if (classifySubject(it.subject) === 'other') continue;
			const body = await getText(POST + it.postId, { headers: HEADERS });
			raw.push({ key: `post:${it.postId}`, body });
			posts.push(parsePost(body));
		}
		return { posts, items, raw };
	})();
	feedCache = { at: Date.now(), feed };
	// A failed fetch should not stick for ten minutes.
	feed.catch(() => {
		feedCache = undefined;
	});
	return feed;
}

/** Forget the shared feed (tests, or a manual re-sync). */
export const resetFeed = () => {
	feedCache = undefined;
};

/** Every classified post becomes an announcement; version notices add one per newly listed agent. */
export function announcementsFrom(feed: Pick<Feed, 'posts' | 'items'>): Patch<Announcement>[] {
	const out: Patch<Announcement>[] = [];
	for (const it of feed.items) {
		const kind = classifySubject(it.subject);
		if (kind === 'other') continue;
		out.push({
			game: 'zzz',
			postId: it.postId,
			kind,
			subject: it.subject,
			postedAt: it.createdAt,
			provenance: prov(it.postId),
		});
	}
	for (const p of feed.posts) {
		if (classifySubject(p.subject) !== 'version') continue;
		for (const name of parseVersionNotice(p).newAgents)
			out.push({
				game: 'zzz',
				postId: `${p.postId}:${slug(name)}`,
				kind: 'character',
				subject: `${name} arrives in ${p.subject.match(VERSION)?.[0] ?? 'the next version'}`,
				characterName: name,
				postedAt: p.createdAt,
				provenance: prov(p.postId),
			});
	}
	return out;
}

const CADENCE = '*/30 * * * *';

export const newsBanners: Source<Banner> = {
	id: 'hoyolab-news',
	cadence: CADENCE,
	async run(ctx) {
		const feed = await loadFeed();
		const records = feed.posts
			.filter((p) => classifySubject(p.subject) === 'banner')
			.flatMap((p) => parseChannels(p, ctx.known));
		return { records, raw: feed.raw };
	},
};

export const newsVersions: Source<GameVersion> = {
	id: 'hoyolab-news',
	cadence: CADENCE,
	async run() {
		const feed = await loadFeed();
		const records = feed.posts
			.filter((p) => classifySubject(p.subject) === 'version')
			.flatMap((p) => {
				const v = parseVersionNotice(p).version;
				return v ? [v] : [];
			});
		return { records, raw: [] };
	},
};

export const newsEvents: Source<GameEvent> = {
	id: 'hoyolab-news',
	cadence: CADENCE,
	async run() {
		const feed = await loadFeed();
		const records = feed.posts
			.filter((p) => classifySubject(p.subject) === 'event')
			.flatMap((p) => {
				const e = parseEventPost(p);
				return e ? [e] : [];
			});
		return { records, raw: [] };
	},
};

export const newsAnnouncements: Source<Announcement> = {
	id: 'hoyolab-news',
	cadence: CADENCE,
	async run() {
		const feed = await loadFeed();
		return { records: announcementsFrom(feed), raw: [] };
	},
};
