// Activities (mockup ZZZ-Activities.dc.html): every mode in one place — what it is and when it resets (from
// the ZZZ wiki, CC BY-SA), how far you are (HoYoLAB, where it reports), your best teams for it (the
// engine's endgame picks) and the strategy guides and videos for it.

import { getDb, t } from '@gp/db';
import { and, desc, eq, like, or } from 'drizzle-orm';
import { characterIndex, readCache } from '#lib/server/cache.ts';
import type { PageServerLoad } from './$types';

type Pick = { teams: { ids: string[]; total: number }[]; total: number };

export const load: PageServerLoad = ({ params, url, locals }) => {
	const db = getDb();
	const game = params.game;
	const list = db.select().from(t.activities).where(eq(t.activities.game, game)).all();
	const ORDER = [
		'shiyu',
		'deadly-assault',
		'hollow-zero',
		'labyrinth',
		'notorious-hunt',
		'expert-challenge',
		'combat-simulation',
		'routine-cleanup',
	];
	list.sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));
	const cur = list.find((a) => a.id === url.searchParams.get('id')) ?? list[0] ?? null;
	if (!cur)
		return {
			title: 'Activities',
			list,
			cur: null,
			progress: null,
			teams: [] as Pick['teams'],
			guides: [],
			videos: [],
			chars: characterIndex(game),
		};

	// Progress from the signed-in account: endgame results, and the weekly bounty from live notes.
	const account = db
		.select({ id: t.accounts.id })
		.from(t.accounts)
		.where(and(eq(t.accounts.profileId, locals.profileId), eq(t.accounts.game, game)))
		.get();
	let progress: string | null = null;
	if (account && cur.mode) {
		const run = db
			.select()
			.from(t.endgameRuns)
			.where(and(eq(t.endgameRuns.accountId, account.id), eq(t.endgameRuns.mode, cur.mode)))
			.orderBy(desc(t.endgameRuns.startAt))
			.get();
		const s = (run?.summary ?? {}) as { cleared?: boolean; totalScore?: number; totalStars?: number };
		if (run)
			progress =
				cur.mode === 'shiyu'
					? s.cleared
						? 'Cleared the last floor this cycle'
						: 'Not cleared yet this cycle'
					: `Score ${(s.totalScore ?? 0).toLocaleString('en-US')}${s.totalStars ? ` · ${s.totalStars} stars` : ''}`;
	} else if (account && cur.id === 'hollow-zero') {
		const notes = db
			.select()
			.from(t.accountState)
			.where(and(eq(t.accountState.accountId, account.id), eq(t.accountState.kind, 'notes')))
			.get()?.data as { bounty?: { current: number; max: number } } | undefined;
		if (notes?.bounty)
			progress = `Bounty commissions ${notes.bounty.current} / ${notes.bounty.max} this week`;
	}
	const pick = cur.mode ? readCache<Pick>(locals.profileId, 'endgame', cur.mode) : null;
	// Strategy: guides about this mode (wiki, approved, external, yours), then videos whose title names it.
	const guides = db
		.select()
		.from(t.guides)
		.where(and(eq(t.guides.game, game), eq(t.guides.category, 'activities')))
		.all()
		.filter((g) => g.subjects.includes(cur.id) && g.status !== 'draft');
	const videos = db
		.select()
		.from(t.media)
		.where(
			and(
				eq(t.media.game, game),
				or(like(t.media.title, `%${cur.name}%`), like(t.media.title, `%${cur.name.split(' ')[0]}%`)),
			),
		)
		.orderBy(desc(t.media.publishedAt))
		.limit(4)
		.all();
	return {
		title: 'Activities',
		list,
		cur,
		progress,
		teams: pick?.teams ?? [],
		guides,
		videos,
		chars: characterIndex(game),
	};
};
