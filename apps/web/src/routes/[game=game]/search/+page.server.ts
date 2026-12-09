// Search & Ask (mockup ZZZ-Search-Ask.dc.html): instant results by name across agents, items (W-Engines
// and the catalog), events and announcements. Works with AI off; the page asks the model only when you
// press Ask. Phase 9C replaces the name match with the full-text index over wiki, guides and news.

import { getDb, t } from '@gp/db';
import { and, desc, eq, like } from 'drizzle-orm';
import { aiOffReason } from '#lib/server/ai.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url, locals }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const db = getDb();
	const game = params.game;
	// LIKE with the user's text: % and _ are escaped so they match literally.
	const pat = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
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
	const groups = q
		? [
				{
					label: 'Agents',
					items: db
						.select()
						.from(t.characters)
						.where(and(eq(t.characters.game, game), like(t.characters.name, pat)))
						.limit(8)
						.all()
						.map((c) => ({
							title: c.name,
							meta: `${c.role}${wanted.has(c.id) ? ' · ★ wanted' : ''}`,
							href: `agent/${c.id}`,
						})),
				},
				{
					label: 'Items',
					items: [
						...db
							.select()
							.from(t.weapons)
							.where(and(eq(t.weapons.game, game), like(t.weapons.name, pat)))
							.limit(6)
							.all()
							.map((w) => ({
								title: w.name,
								meta: `W-Engine · ${w.rarity}-rank`,
								href: `database/weapons/${w.id}`,
							})),
						...db
							.select()
							.from(t.catalog)
							.where(and(eq(t.catalog.game, game), like(t.catalog.name, pat)))
							.limit(6)
							.all()
							.map((c) => ({
								title: c.name,
								meta:
									c.kind === 'disc'
										? 'Drive Disc set'
										: c.kind === 'bangboo'
											? 'Bangboo'
											: c.kind === 'material'
												? 'Material'
												: c.kind,
								href: `database/${c.kind === 'disc' ? 'discs' : c.kind === 'material' ? 'materials' : c.kind}/${c.id}`,
							})),
					],
				},
				{
					label: 'Events',
					items: db
						.select()
						.from(t.events)
						.where(and(eq(t.events.game, game), like(t.events.name, pat)))
						.orderBy(desc(t.events.endAt))
						.limit(6)
						.all()
						.map((e) => ({
							title: e.name,
							meta: `ends ${new Date(e.endAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
							href: 'calendar',
						})),
				},
				{
					label: 'News',
					items: db
						.select()
						.from(t.announcements)
						.where(and(eq(t.announcements.game, game), like(t.announcements.subject, pat)))
						.orderBy(desc(t.announcements.postedAt))
						.limit(6)
						.all()
						.map((a) => ({
							title: a.subject,
							meta: `HoYoLAB · ${new Date(a.postedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
							href: a.provenance.url ?? '',
							external: true,
						})),
				},
			].filter((g) => g.items.length)
		: [];
	return { title: 'Search & Ask', q, groups, ai: aiOffReason() === null };
};
