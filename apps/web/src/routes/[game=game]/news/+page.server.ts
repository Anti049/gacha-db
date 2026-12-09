// News (mockup ZZZ-News.dc.html): one feed of official HoYoLAB notices, zzz-build articles (headline, their
// share summary and link), videos from the channels you follow, and new codes. Items about agents you
// marked wanted are flagged. You choose your YouTube channels here (kept in the profile settings).

import { getDb, t } from '@gp/db';
import { fail } from '@sveltejs/kit';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { readSettings, updateSettings } from '#lib/server/cache.ts';
import type { Actions, PageServerLoad } from './$types';

/** A YouTube channel id ("UC…", 24 characters) from a channel URL or the bare id. */
const channelIdFrom = (s: string) => s.match(/(UC[\w-]{22})/)?.[1] ?? null;

export interface NewsItem {
	kind: 'official' | 'guide' | 'video' | 'codes';
	src: string;
	date: string;
	title: string;
	summary: string;
	url: string | null;
	image: string | null;
	wanted: boolean;
}

export const load: PageServerLoad = ({ params, locals }) => {
	const db = getDb();
	const game = params.game;
	const chars = db
		.select({ id: t.characters.id, name: t.characters.name })
		.from(t.characters)
		.where(eq(t.characters.game, game))
		.all();
	const wanted = new Set(
		db
			.select({ id: t.wishlist.characterId })
			.from(t.wishlist)
			.where(
				and(
					eq(t.wishlist.profileId, locals.profileId),
					eq(t.wishlist.game, game),
					eq(t.wishlist.wanted, true),
				),
			)
			.all()
			.map((w) => w.id),
	);
	const wantedNames = chars.filter((c) => wanted.has(c.id)).map((c) => c.name.toLowerCase());
	const aboutWanted = (text: string, ids: string[] = []) =>
		ids.some((id) => wanted.has(id)) || wantedNames.some((n) => text.toLowerCase().includes(n));
	const items: NewsItem[] = [
		...db
			.select()
			.from(t.announcements)
			.where(eq(t.announcements.game, game))
			.orderBy(desc(t.announcements.postedAt))
			.limit(40)
			.all()
			.map(
				(a): NewsItem => ({
					kind: 'official',
					src: 'Official',
					date: a.postedAt,
					title: a.subject,
					summary: `HoYoLAB ${a.kind} notice.`,
					url: a.provenance.url ?? null,
					image: null,
					wanted: aboutWanted(a.subject),
				}),
			),
		...db
			.select()
			.from(t.articles)
			.where(eq(t.articles.game, game))
			.orderBy(desc(t.articles.publishedAt))
			.limit(40)
			.all()
			.map(
				(a): NewsItem => ({
					kind: 'guide',
					src: 'zzz-build',
					date: a.publishedAt ?? '',
					title: a.title,
					summary: a.summary ?? 'Summary and link only; the article opens on zzz-build.',
					url: a.url,
					image: a.image,
					wanted: aboutWanted(a.title, a.mentions),
				}),
			),
		...db
			.select()
			.from(t.media)
			.where(eq(t.media.game, game))
			.orderBy(desc(t.media.publishedAt))
			.limit(40)
			.all()
			.map(
				(m): NewsItem => ({
					kind: 'video',
					src: m.kind === 'official' ? 'Official video' : 'Video',
					date: m.publishedAt ?? '',
					title: m.title,
					summary: m.channel ? `${m.channel} on YouTube.` : 'On YouTube.',
					url: m.url,
					image: m.thumb,
					wanted: aboutWanted(m.title, m.mentions),
				}),
			),
		// Active codes only: expired ones are history, not news. They are folded into ONE item, dated by the
		// newest code, because "first seen" is when our sync noticed them: a fresh sync would otherwise stack
		// every code at the top of the feed and push the articles and videos out of sight.
		...((codes) =>
			codes.length
				? [
						{
							kind: 'codes',
							src: 'Codes',
							date: codes[0]?.firstSeen ?? '',
							title: codes.length === 1 ? 'New redemption code' : `${codes.length} active redemption codes`,
							summary: codes.map((c) => (c.rewards ? `${c.code} (${c.rewards})` : c.code)).join(' · '),
							url: null,
							image: null,
							wanted: false,
						} satisfies NewsItem,
					]
				: [])(
			db
				.select()
				.from(t.codes)
				.where(and(eq(t.codes.game, game), isNull(t.codes.expiredAt)))
				.orderBy(desc(t.codes.firstSeen))
				.limit(12)
				.all(),
		),
	].sort((a, b) => b.date.localeCompare(a.date));
	const channels =
		(readSettings(locals.profileId).videoChannels as { id: string; name: string }[] | undefined) ?? [];
	return { title: 'News', items: items.slice(0, 120), channels };
};

export const actions: Actions = {
	// Follow a YouTube channel: a channel URL or a "UC…" id (handles like @name need the channel URL).
	addChannel: async ({ request, locals }) => {
		const f = await request.formData();
		const id = channelIdFrom(String(f.get('channel') ?? ''));
		if (!id)
			return fail(400, {
				error: 'Paste the channel URL with its id (youtube.com/channel/UC…) or the UC… id itself',
			});
		const name =
			String(f.get('name') ?? '')
				.trim()
				.slice(0, 60) || id;
		updateSettings(locals.profileId, (s) => {
			const cur = ((s.videoChannels as { id: string; name: string }[] | undefined) ?? []).filter(
				(c) => c.id !== id,
			);
			s.videoChannels = [...cur, { id, name }].slice(0, 20);
		});
		return { ok: true };
	},
	removeChannel: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		updateSettings(locals.profileId, (s) => {
			s.videoChannels = ((s.videoChannels as { id: string; name: string }[] | undefined) ?? []).filter(
				(c) => c.id !== id,
			);
		});
		return { ok: true };
	},
};
