// Knowledge-hub reads for the web app (Phase 9C): what the agent page's extra tabs and the Team Builder's
// guide panels show. Plain queries over the tables the worker's knowledge jobs fill.
import { getDb, t } from '@gp/db';
import type { AgentHub, HubGuide } from '@gp/ui/data';
import { and, desc, eq, like } from 'drizzle-orm';

const GUIDE_RANK: Record<string, number> = { approved: 0, yours: 1, draft: 2, external: 3, wiki: 4 };
const toGuide = (g: typeof t.guides.$inferSelect): HubGuide => ({
	id: g.id,
	title: g.title,
	status: g.status,
	body: g.body,
	url: g.url,
	model: g.model,
	subjects: g.subjects,
});

/** Guides whose subjects include every id given (team guides: the exact three agents). */
export function guidesAbout(game: string, ids: string[], category?: string): HubGuide[] {
	return getDb()
		.select()
		.from(t.guides)
		.where(and(eq(t.guides.game, game), ...(category ? [eq(t.guides.category, category)] : [])))
		.all()
		.filter((g) => ids.every((id) => g.subjects.includes(id)))
		.sort((a, b) => (GUIDE_RANK[a.status] ?? 9) - (GUIDE_RANK[b.status] ?? 9))
		.map(toGuide);
}

/** Everything the agent page's hub tabs show for one agent. `bestTeam` picks the rotation guide. */
export function agentHub(game: string, id: string, name: string, bestTeam: string[] | null): AgentHub {
	const db = getDb();
	const lore =
		db
			.select()
			.from(t.wikiPages)
			.where(and(eq(t.wikiPages.game, game), eq(t.wikiPages.subjectId, id), eq(t.wikiPages.kind, 'lore')))
			.get() ?? null;
	const voicePage =
		db
			.select()
			.from(t.wikiPages)
			.where(and(eq(t.wikiPages.game, game), eq(t.wikiPages.subjectId, id), eq(t.wikiPages.kind, 'voice')))
			.get() ?? null;
	const media = db
		.select()
		.from(t.media)
		.where(eq(t.media.game, game))
		.orderBy(desc(t.media.publishedAt))
		.all()
		.filter((m) => m.mentions.includes(id));
	const reviewVideos = media.filter(
		(m) => m.kind === 'video' && /review|worth|guide|build|showcase/i.test(m.title),
	);
	const rotation = bestTeam ? (guidesAbout(game, bestTeam, 'teams')[0] ?? null) : null;
	return {
		howto: guidesAbout(game, [id], 'agents'),
		rotation,
		lore: lore
			? {
					title: lore.title,
					url: lore.url,
					summary: lore.summary,
					sections: lore.sections,
					facts: lore.facts,
				}
			: null,
		voice: db
			.select({ group: t.voiceLines.group, title: t.voiceLines.title, text: t.voiceLines.text })
			.from(t.voiceLines)
			.where(and(eq(t.voiceLines.game, game), eq(t.voiceLines.characterId, id)))
			.orderBy(t.voiceLines.sort)
			.all(),
		voiceUrl: voicePage?.url ?? null,
		outfits: db
			.select({
				name: t.outfits.name,
				kind: t.outfits.kind,
				description: t.outfits.description,
				obtain: t.outfits.obtain,
				url: t.outfits.url,
			})
			.from(t.outfits)
			.where(and(eq(t.outfits.game, game), eq(t.outfits.characterId, id)))
			.all()
			.sort((a, b) => Number(b.kind === 'Default') - Number(a.kind === 'Default')),
		official: media
			.filter((m) => m.kind === 'official')
			.slice(0, 6)
			.map((m) => ({
				title: m.title,
				url: m.url,
				publishedAt: m.publishedAt,
				thumb: m.thumb,
				channel: m.channel,
			})),
		videos: media
			.filter((m) => m.kind === 'video')
			.slice(0, 8)
			.map((m) => ({
				title: m.title,
				url: m.url,
				publishedAt: m.publishedAt,
				thumb: m.thumb,
				channel: m.channel,
			})),
		story: db
			.select()
			.from(t.story)
			.where(and(eq(t.story.game, game), like(t.story.characters, `%"${id}"%`)))
			.all()
			.sort((a, b) => a.kind.localeCompare(b.kind) || (a.sort ?? a.title).localeCompare(b.sort ?? b.title))
			.slice(0, 40)
			.map((s) => ({ title: s.title, kind: s.kind, chapter: s.chapter, summary: s.summary, url: s.url })),
		reviews: [
			...db
				.select()
				.from(t.reviews)
				.where(and(eq(t.reviews.game, game), eq(t.reviews.characterId, id)))
				.all()
				.map((r) => ({ source: r.source, title: r.title, url: r.url })),
			...reviewVideos.slice(0, 3).map((m) => ({ source: 'youtube', title: m.title, url: m.url })),
		],
		wikiTitle: lore ? lore.title.replace(/\/Lore$/, '') : name,
	};
}
