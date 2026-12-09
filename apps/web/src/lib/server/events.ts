// Event guides (Phase 9D.5): one page per event from the official notice (dates, unlock, rewards), the wiki's
// event page (CC BY-SA) and stage notes from the guides table (approved, or an AI draft marked as such).
import { getDb, t } from '@gp/db';
import { and, eq } from 'drizzle-orm';

/** A web event: HoYoLAB's browser events, named so in their notice ("Web Event", "HoYoLAB event"). */
export const isWebEvent = (e: { name: string; requirements: string | null }) =>
	/web event|hoyolab/i.test(e.name) || /hoyolab|web event/i.test(e.requirements ?? '');

/** Rewards that are always worth the time, whatever your goals: pull currency. */
const ALWAYS = /polychrome|master tape|encrypted/i;
/** Rewards that are rarely the reason to play an event. */
const LOW = /denn(y|ies)|bangboo algorithm|investigator log/i;

export function eventGuide(profileId: number, game: string, id: string) {
	const db = getDb();
	const ev = db
		.select()
		.from(t.events)
		.where(and(eq(t.events.game, game), eq(t.events.id, id)))
		.get();
	if (!ev) return null;
	const page = db
		.select()
		.from(t.wikiPages)
		.where(and(eq(t.wikiPages.game, game), eq(t.wikiPages.kind, 'event'), eq(t.wikiPages.subjectId, id)))
		.get();
	const notes = db
		.select()
		.from(t.guides)
		.where(and(eq(t.guides.game, game), eq(t.guides.category, 'events')))
		.all()
		.filter((g) => g.subjects.includes(id) && g.status !== 'rejected')
		// An approved guide wins over a draft.
		.sort((a, b) => Number(b.status === 'approved') - Number(a.status === 'approved'))[0];

	// Materials your goals still need: names from each goal agent's build guide.
	const goalChars = db
		.select({ target: t.goals.target })
		.from(t.goals)
		.where(and(eq(t.goals.profileId, profileId), eq(t.goals.game, game)))
		.all()
		.map((g) => (g.target as { id?: string }).id)
		.filter(Boolean) as string[];
	const needs = db
		.select()
		.from(t.builds)
		.where(eq(t.builds.game, game))
		.all()
		.filter((b) => goalChars.includes(b.characterId))
		.map((b) => b.materials.map((m) => m.name.toLowerCase()));
	const rewards: { text: string; why: string; rank: number }[] = [];
	if (ev.currencyAmount)
		rewards.push({
			text: `${ev.currencyAmount} Polychromes`,
			why: ev.currencyConfidence === 'ocr' ? 'always (amount read from the notice image)' : 'always',
			rank: 0,
		});
	for (const r of ev.rewardTypes) {
		if (ALWAYS.test(r)) rewards.push({ text: r, why: 'always', rank: 0 });
		else if (LOW.test(r)) rewards.push({ text: r, why: 'low priority', rank: 2 });
		else {
			const n = needs.filter((list) =>
				list.some((m) => m.includes(r.toLowerCase()) || r.toLowerCase().includes(m)),
			).length;
			rewards.push({
				text: r,
				why: n
					? `a goal needs them (yes: ${n} ${n === 1 ? 'goal' : 'goals'})`
					: 'no goal needs them right now',
				rank: n ? 1 : 2,
			});
		}
	}
	rewards.sort((a, b) => a.rank - b.rank);

	// "How to do it": the unlock from the notice, then the wiki's summary and the first lines of its sections.
	const how: string[] = [];
	if (ev.requirements) how.push(`Unlock: ${ev.requirements}.`.replace(/\.\.$/, '.'));
	if (page?.summary) how.push(page.summary);
	// Dates and the unlock already come from the notice; navigation-type sections say nothing about playing.
	const SKIP =
		/^(duration|requirements?|other languages|change history|navigation|gallery|trivia|rewards?)$/i;
	for (const s of page?.sections ?? []) {
		if (SKIP.test(s.heading.trim())) continue;
		// Each wiki bullet is one line here, without its bullet mark.
		for (const line of s.text.split(/\n/)) {
			const text = line.replace(/^\s*[•*-]\s*/, '').trim();
			if (text.length > 30 && how.length < 6) how.push(text.slice(0, 260));
		}
	}
	const now = Date.now();
	return {
		id: ev.id,
		name: ev.name,
		endAt: ev.endAt,
		daysLeft: Math.max(0, Math.ceil((Date.parse(ev.endAt) - now) / 86_400_000)),
		ended: Date.parse(ev.endAt) < now,
		amount: ev.currencyAmount,
		amountFrom: ev.currencyConfidence,
		noticeUrl: ev.provenance.url ?? null,
		wikiUrl: page?.url ?? null,
		how,
		notes: notes ? { id: notes.id, status: notes.status, body: notes.body ?? '' } : null,
		rewards,
		web: isWebEvent(ev),
	};
}

/** Other web events running now (for the Web events card), excluding the page's own event. */
export function liveWebEvents(game: string, except: string) {
	const iso = new Date().toISOString();
	return getDb()
		.select()
		.from(t.events)
		.where(eq(t.events.game, game))
		.all()
		.filter((e) => e.endAt > iso && e.id !== except && isWebEvent(e))
		.map((e) => ({ id: e.id, name: e.name, amount: e.currencyAmount }));
}
