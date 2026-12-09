// Database: one kind of item, the selected one and the agents recommended for it. The game-data kinds go
// through the shared view; the Phase 9C kinds (story, missions, terms, systems, NPCs & lore, the banner
// archive) are read here from the knowledge tables and shaped the same way, so one page renders both.

import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { type DatabaseItem, type DatabaseKind, databaseView, type KnowledgeKind } from '@gp/ui/data';
import { error } from '@sveltejs/kit';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { serverReader } from '#lib/server/reader.ts';
import type { PageServerLoad } from './$types';

const KINDS: DatabaseKind[] = ['weapons', 'discs', 'bangboo', 'materials', 'enemies'];
const KNOWLEDGE: KnowledgeKind[] = ['story', 'missions', 'terms', 'systems', 'lore', 'banners'];
/** Item ids in the URL: wiki titles with "/" swapped for "~" so they stay one path segment. */
const toId = (title: string) => title.replace(/\//g, '~');

export const load: PageServerLoad = async ({ locals, params }) => {
	const kind = params.kind as DatabaseKind | KnowledgeKind;
	if (KINDS.includes(kind as DatabaseKind)) {
		const v = await databaseView(
			serverReader(locals.profileId, params.game as GameId),
			kind as DatabaseKind,
			params.id ?? null,
		);
		return { title: v.selected ? `${v.selected.name} · Database` : 'Database', v };
	}
	if (!KNOWLEDGE.includes(kind as KnowledgeKind)) error(404, 'Unknown kind');
	const v = knowledgeView(params.game, kind as KnowledgeKind, params.id ?? null);
	return { title: v.selected ? `${v.selected.name} · Database` : 'Database', v };
};

type Rec = {
	id: string;
	name: string;
	iconUrl: string | null;
	position: string;
	attribute?: string;
	note?: string;
};

function knowledgeView(game: string, kind: KnowledgeKind, id: string | null) {
	const db = getDb();
	const chars = db
		.select({
			id: t.characters.id,
			name: t.characters.name,
			iconUrl: t.characters.iconUrl,
			attribute: t.characters.attribute,
		})
		.from(t.characters)
		.where(eq(t.characters.game, game))
		.all();
	const rec = (ids: string[], position: string): Rec[] =>
		chars
			.filter((c) => ids.includes(c.id))
			.map((c) => ({ id: c.id, name: c.name, iconUrl: c.iconUrl, attribute: c.attribute, position }));
	let items: (DatabaseItem & { related: string[] })[];
	if (kind === 'story' || kind === 'missions') {
		const kinds = kind === 'story' ? ['Main Story', 'Agent Story', 'Story', 'Event Story'] : ['Commission'];
		items = db
			.select()
			.from(t.story)
			.where(and(eq(t.story.game, game), inArray(t.story.kind, kinds)))
			.all()
			.sort(
				(a, b) =>
					a.kind.localeCompare(b.kind) ||
					(a.sort ?? '').localeCompare(b.sort ?? '') ||
					a.title.localeCompare(b.title),
			)
			.map((s) => ({
				id: toId(s.id),
				name: s.title,
				rarity: null,
				type: s.kind,
				iconUrl: null,
				related: s.characters,
				detail: {
					summary: s.summary,
					sections: s.chapter ? [{ heading: 'Chapter', text: s.chapter }] : [],
					url: s.url,
				},
			}));
	} else if (kind === 'banners') {
		const name = (x: string) =>
			chars.find((c) => c.id === x)?.name ??
			db.select({ n: t.weapons.name }).from(t.weapons).where(eq(t.weapons.id, x)).get()?.n ??
			x.replace(/^name:/, '');
		items = db
			.select()
			.from(t.banners)
			.where(eq(t.banners.game, game))
			.orderBy(desc(t.banners.endAt))
			.all()
			.map((b) => ({
				id: toId(b.id),
				name: `${b.featuredIds.map(name).join(', ')}`,
				rarity: null,
				type: b.kind === 'weapon' ? 'W-Engine' : 'Agent',
				iconUrl: b.artUrl ?? null,
				related: b.kind === 'weapon' ? [] : b.featuredIds,
				detail: {
					summary: `${b.channelName} · ${b.startAt ? new Date(b.startAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'with the update'} – ${new Date(b.endAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}${b.isRerun ? ' · rerun' : ''}`,
					sections: b.featuredA.length
						? [{ heading: 'Featured A-rank', text: b.featuredA.map(name).join(', ') }]
						: [],
					url: b.provenance.url ?? null,
				},
			}));
	} else {
		const pageKinds = { terms: ['term'], systems: ['system', 'activity'], lore: ['faction', 'npc'] }[kind];
		items = db
			.select()
			.from(t.wikiPages)
			.where(and(eq(t.wikiPages.game, game), inArray(t.wikiPages.kind, pageKinds)))
			.all()
			.sort((a, b) => a.title.localeCompare(b.title))
			.map((p) => {
				// Related agents: a faction's members, or agents a page names in its facts.
				const text = Object.values(p.facts).join(', ').toLowerCase();
				const related = chars
					.filter((c) => c.name.length > 2 && text.includes(c.name.toLowerCase()))
					.map((c) => c.id);
				return {
					id: toId(p.title),
					name: p.title,
					rarity: null,
					type: p.kind === 'npc' ? 'NPC' : p.kind[0]?.toUpperCase() + p.kind.slice(1),
					iconUrl: null,
					related,
					detail: { summary: p.summary, sections: p.sections, url: p.url, facts: p.facts },
				};
			});
		// Phase 9D: HoYoWiki's own menus for the same tabs (Resonium, Gear, Combat… / NPCs, districts, factions).
		// Their ids carry a "hw-" prefix so they never clash with Fandom titles.
		if (kind === 'systems' || kind === 'lore') {
			const taken = new Set(items.map((i) => i.name.toLowerCase()));
			for (const e of db
				.select()
				.from(t.wikiEntries)
				.where(and(eq(t.wikiEntries.game, game), eq(t.wikiEntries.grp, kind)))
				.all()) {
				if (taken.has(e.name.toLowerCase())) continue;
				const text = [...e.fields.map((f) => f.value), ...e.sections.map((x) => x.text)]
					.join(' ')
					.toLowerCase();
				items.push({
					id: `hw-${e.entryId}`,
					name: e.name,
					rarity: null,
					type: e.kind,
					iconUrl: e.iconUrl,
					related: chars
						.filter((c) => c.name.length > 2 && text.includes(c.name.toLowerCase()))
						.map((c) => c.id),
					detail: {
						summary: '',
						sections: e.sections,
						url: e.provenance.url ?? null,
						facts: Object.fromEntries(e.fields.map((f) => [f.key, f.value])),
						source: 'hoyowiki',
					},
				});
			}
			items.sort((a, b) => a.name.localeCompare(b.name));
		}
	}
	const selected = items.find((i) => i.id === id) ?? items[0] ?? null;
	const recommended = selected ? rec(selected.related, kind === 'banners' ? 'Featured' : '') : [];
	return {
		kind,
		items: items.map(({ related: _r, ...i }) => i),
		selected: selected ? (({ related: _r, ...i }) => i)(selected) : null,
		ownedSelected: false,
		recommended,
	};
}
