// "Ask your roster" tools (Phase 9.6): read-only wrappers over the engine and the database. The endgame
// and pull-priority tools read the same engine cache the Endgame and Pulls pages show, so the numbers in an
// answer match the pages exactly. Agents are named in results so the model never has to guess ids.
import { type Db, t } from '@gp/db';
import {
	allTeams,
	bestDisjoint,
	cdf,
	compareInvestments,
	copiesPmf,
	type EngineInput,
	featuredPmf,
	type Gain,
	rankByGain,
	scoreTeam,
	type TeamScore,
} from '@gp/engine';
import { approvedInvestments, buildInput, currentPity, searchIndex } from '@gp/server';
import { and, asc, eq, gt, like } from 'drizzle-orm';
import type { ChatTool } from './types';

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
	type: 'object',
	properties,
	required,
	additionalProperties: false,
});

/** An agent id from an id, name or full name. Throws a message the model can act on. */
export function resolveId(x: EngineInput, nameOrId: string): string {
	const q = String(nameOrId).trim().toLowerCase();
	const c =
		x.characters.find((ch) => ch.id === nameOrId) ??
		x.characters.find((ch) => ch.name.toLowerCase() === q) ??
		x.characters.find((ch) => ch.name.toLowerCase().startsWith(q));
	if (!c) throw new Error(`No agent called "${nameOrId}"`);
	return c.id;
}

/** A team as the model sees it: names in slot order, total and the score parts. */
const teamOut = (x: EngineInput, s: TeamScore) => ({
	members: s.ids.map((id) => x.characters.find((c) => c.id === id)?.name ?? id),
	total: s.total,
	parts: s.parts.map((p) => `${p.pts > 0 ? '+' : ''}${p.pts} ${p.label}`),
	...(s.projected ? { needsAgentsYouDoNotOwn: true } : {}),
	...(s.lead ? { lead: s.lead.why } : {}),
});

function cached<T>(db: Db, profileId: number, kind: string, key: string): T | undefined {
	return db
		.select()
		.from(t.engineCache)
		.where(
			and(eq(t.engineCache.profileId, profileId), eq(t.engineCache.kind, kind), eq(t.engineCache.key, key)),
		)
		.get()?.data as T | undefined;
}

export function rosterTools(db: Db, profileId: number, game = 'zzz'): ChatTool[] {
	// Built once per question: the engine input is a snapshot of this profile right now.
	let input: EngineInput | undefined;
	const x = () => (input ??= buildInput(db, profileId, game));
	const name = (id: string) => x().characters.find((c) => c.id === id)?.name ?? id;

	return [
		{
			name: 'list_roster',
			description:
				'Agents the user owns: name, specialty, attribute, Mindscape rank (M0–M6), level and W-Engine.',
			input: obj({}),
			run: async () => {
				const weapons = new Map(
					db
						.select({ id: t.weapons.id, name: t.weapons.name })
						.from(t.weapons)
						.where(eq(t.weapons.game, game))
						.all()
						.map((w) => [w.id, w.name]),
				);
				return [...x().owned].map(([id, o]) => {
					const c = x().characters.find((ch) => ch.id === id);
					return {
						name: name(id),
						role: c?.role,
						attribute: c?.attribute,
						mindscape: `M${o.rank}`,
						level: o.level,
						wEngine: o.weaponId ? (weapons.get(o.weaponId) ?? o.weaponId) : null,
					};
				});
			},
		},
		{
			name: 'best_teams',
			description:
				"The user's best three-agent teams by the planner's score. pool 'owned' uses owned agents; 'projected' adds planned wishlist agents.",
			input: obj(
				{
					pool: { type: 'string', enum: ['owned', 'projected'] },
					minScore: { type: 'number', description: 'Only teams scoring at least this' },
					includes: {
						type: 'array',
						items: { type: 'string' },
						description: 'Agent names every team must contain',
					},
					limit: { type: 'integer', minimum: 1, maximum: 10 },
				},
				['pool'],
			),
			run: async (args) => {
				const a = args as {
					pool: 'owned' | 'projected';
					minScore?: number;
					includes?: string[];
					limit?: number;
				};
				const must = (a.includes ?? []).map((n) => resolveId(x(), n));
				const teams = allTeams(x(), a.pool === 'projected' ? 'projected' : 'owned', a.minScore ?? 0).filter(
					(s) => must.every((id) => s.ids.includes(id)),
				);
				return teams.slice(0, Math.min(10, a.limit ?? 5)).map((s) => teamOut(x(), s));
			},
		},
		{
			name: 'score_team',
			description: 'Score one three-agent team (owned or not) and show what the score is made of.',
			input: obj({ members: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 } }, [
				'members',
			]),
			run: async (args) =>
				teamOut(
					x(),
					scoreTeam(
						(args as { members: string[] }).members.map((n) => resolveId(x(), n)),
						x(),
					),
				),
		},
		{
			name: 'endgame_picks',
			description:
				"The planner's picks for an endgame mode: Shiyu Defense uses 2 teams, Deadly Assault 3, no agent twice. Same numbers as the Endgame page.",
			input: obj({ mode: { type: 'string', enum: ['shiyu', 'deadly-assault'] } }, ['mode']),
			run: async (args) => {
				const mode = (args as { mode: string }).mode === 'shiyu' ? 'shiyu' : 'deadly-assault';
				const r =
					cached<{ teams: TeamScore[]; total: number }>(db, profileId, 'endgame', mode) ??
					bestDisjoint(allTeams(x(), 'owned'), mode === 'shiyu' ? 2 : 3);
				return { mode, total: r.total, teams: r.teams.map((s) => teamOut(x(), s)) };
			},
		},
		{
			name: 'pull_priority',
			description:
				'Agents on current or upcoming banners and the wishlist, ranked by how much each would raise the endgame picks. Same list as the Pulls page.',
			input: obj({}),
			run: async () => {
				const r =
					cached<(Gain & { banner: string | null; expectedPulls: number; worstCase: number })[]>(
						db,
						profileId,
						'priority',
						'agents',
					) ?? rankByGain([...x().projected], x());
				return r.slice(0, 10).map((g) => ({
					agent: name(g.id),
					gain: g.gain,
					alreadyOwned: g.duplicate,
					banner: (g as { banner?: string | null }).banner ?? null,
					newTeams: g.newTeams.map((ids) => ids.map(name)),
				}));
			},
		},
		{
			name: 'odds',
			description:
				"Chance of getting the featured agent within a number of pulls from the user's current pity; withWeapon also needs the featured W-Engine (best split of the pulls).",
			input: obj({ pulls: { type: 'integer', minimum: 0, maximum: 1000 }, withWeapon: { type: 'boolean' } }, [
				'pulls',
			]),
			run: async (args) => {
				const a = args as { pulls: number; withWeapon?: boolean };
				const pity = currentPity(db, profileId, game);
				const agent = cdf(featuredPmf(x().pity.character, pity.agent));
				const at = (c: number[], n: number) => (n <= 0 ? 0 : (c[Math.min(n, c.length - 1)] ?? 1));
				if (!a.withWeapon) return { pulls: a.pulls, pity, chanceAgent: round(at(agent, a.pulls)) };
				const weapon = cdf(copiesPmf(x().pity.weapon, pity.weapon, 1));
				let best = { chance: 0, agentPulls: 0 };
				for (let k = 0; k <= a.pulls; k++) {
					const p = at(agent, k) * at(weapon, a.pulls - k);
					if (p > best.chance) best = { chance: p, agentPulls: k };
				}
				return {
					pulls: a.pulls,
					pity,
					chanceBoth: round(best.chance),
					bestSplit: { agentChannel: best.agentPulls, weaponChannel: a.pulls - best.agentPulls },
				};
			},
		},
		{
			name: 'search_knowledge',
			description:
				'Search the synced game knowledge: agents, W-Engines, discs, wiki lore and terms, voice lines, story, game modes, guides and news. Returns titles, short excerpts and where each came from; cite them when you use them.',
			input: obj(
				{
					query: { type: 'string' },
					kinds: {
						type: 'array',
						items: { type: 'string' },
						description:
							'Optional: agent, weapon, disc, bangboo, material, lore, faction, term, system, activity, story, voice, guide, news, video, event',
					},
				},
				['query'],
			),
			run: async (args) => {
				const a = args as { query: string; kinds?: string[] };
				return searchIndex(db, game, a.query, {
					limit: 8,
					...(a.kinds?.length ? { kinds: a.kinds } : {}),
				}).map((h) => ({ kind: h.kind, title: h.title, excerpt: h.snippet, link: h.url }));
			},
		},
		{
			name: 'get_agent',
			description:
				"One agent: specialty, attribute, faction, Additional Ability, skills, Mindscapes, the build guide's W-Engines and discs, and the wiki lore summary with its link.",
			input: obj({ agent: { type: 'string' } }, ['agent']),
			run: async (args) => {
				const id = resolveId(x(), (args as { agent: string }).agent);
				const c = db
					.select()
					.from(t.characters)
					.where(and(eq(t.characters.game, game), eq(t.characters.id, id)))
					.get();
				const b = db
					.select()
					.from(t.builds)
					.where(and(eq(t.builds.game, game), eq(t.builds.characterId, id)))
					.get();
				const lore = db
					.select()
					.from(t.wikiPages)
					.where(and(eq(t.wikiPages.game, game), eq(t.wikiPages.subjectId, id), eq(t.wikiPages.kind, 'lore')))
					.get();
				return {
					name: c?.name,
					role: c?.role,
					attribute: c?.attributeVariant ?? c?.attribute,
					faction: c?.faction,
					additionalAbility: c?.kit?.additionalAbility ?? null,
					skills: (c?.kit?.skills ?? []).map((sk) => `${sk.group} — ${sk.name}: ${sk.text.slice(0, 400)}`),
					mindscapes: (c?.kit?.mindscapes ?? []).map(
						(m, i) => `M${i + 1} ${m.name}: ${m.text.slice(0, 300)}`,
					),
					build: b
						? { wEngines: b.weapons, discs: b.discSets, skillPriority: b.skillPriority ?? null }
						: null,
					lore: lore ? { summary: lore.summary, source: `ZZZ wiki: ${lore.title}`, link: lore.url } : null,
					page: `agent/${id}`,
				};
			},
		},
		{
			name: 'get_item',
			description:
				'One W-Engine, Drive Disc set, Bangboo, material or enemy by name: its effect or details and where it comes from.',
			input: obj({ name: { type: 'string' } }, ['name']),
			run: async (args) => {
				const q = `%${(args as { name: string }).name.trim()}%`;
				const w = db
					.select()
					.from(t.weapons)
					.where(and(eq(t.weapons.game, game), like(t.weapons.name, q)))
					.get();
				if (w)
					return {
						kind: 'W-Engine',
						name: w.name,
						rarity: w.rarity,
						role: w.role,
						effectName: w.effectName,
						effect: w.effect,
						stats: w.stats,
						page: `database/weapons/${w.id}`,
					};
				const c = db
					.select()
					.from(t.catalog)
					.where(and(eq(t.catalog.game, game), like(t.catalog.name, q)))
					.get();
				if (c) {
					const m = db
						.select()
						.from(t.materials)
						.where(and(eq(t.materials.game, game), eq(t.materials.name, c.name)))
						.get();
					return {
						kind: c.kind,
						name: c.name,
						rarity: c.rarity,
						details: c.data,
						...(m
							? { farmedIn: m.activity, batteryPerRun: m.batteryPerRun, dropsPerRun: m.dropsPerRun }
							: {}),
						page: `database/${c.kind === 'disc' ? 'discs' : c.kind === 'material' ? 'materials' : c.kind === 'enemy' ? 'enemies' : c.kind}/${c.id}`,
					};
				}
				throw new Error(`No item called "${(args as { name: string }).name}"`);
			},
		},
		{
			name: 'get_activity',
			description:
				'One game mode (Shiyu Defense, Deadly Assault, Hollow Zero, Enigma of the Labyrinth, …): what it is, when it resets, and the wiki link.',
			input: obj({ name: { type: 'string' } }, ['name']),
			run: async (args) => {
				const q = (args as { name: string }).name.trim().toLowerCase();
				const a = db
					.select()
					.from(t.activities)
					.where(eq(t.activities.game, game))
					.all()
					.find((r) => r.id === q || r.name.toLowerCase().includes(q) || q.includes(r.name.toLowerCase()));
				if (!a) throw new Error(`No mode called "${q}"`);
				return {
					name: a.name,
					kind: a.kind,
					reset: a.reset,
					facts: a.facts,
					endgameMode: a.mode,
					source: `ZZZ wiki: ${a.name}`,
					link: a.url,
					page: `activities?id=${a.id}`,
				};
			},
		},
		{
			name: 'get_guide',
			description:
				'Guides about an agent, a team (three agents) or a mode: approved, written or AI draft (marked), with links. Drafts are not reviewed yet: say so.',
			input: obj({ agents: { type: 'array', items: { type: 'string' } }, mode: { type: 'string' } }),
			run: async (args) => {
				const a = args as { agents?: string[]; mode?: string };
				const ids = (a.agents ?? []).map((n) => resolveId(x(), n));
				const subjects = a.mode ? [a.mode] : ids;
				return db
					.select()
					.from(t.guides)
					.where(eq(t.guides.game, game))
					.all()
					.filter((g) => subjects.length && subjects.every((s2) => g.subjects.includes(s2)))
					.slice(0, 5)
					.map((g) => ({
						title: g.title,
						status: g.status,
						text: g.body?.slice(0, 1500) ?? null,
						link: g.status === 'external' ? g.url : `guides/${g.id}`,
					}));
			},
		},
		{
			name: 'get_story',
			description:
				'Story entries (main story episodes, agent stories, commissions) by title or by an agent who appears in them, with summaries and wiki links.',
			input: obj({ title: { type: 'string' }, agent: { type: 'string' } }),
			run: async (args) => {
				const a = args as { title?: string; agent?: string };
				const id = a.agent ? resolveId(x(), a.agent) : null;
				return db
					.select()
					.from(t.story)
					.where(
						and(
							eq(t.story.game, game),
							...(a.title ? [like(t.story.title, `%${a.title}%`)] : []),
							...(id ? [like(t.story.characters, `%"${id}"%`)] : []),
						),
					)
					.limit(8)
					.all()
					.map((s2) => ({
						title: s2.title,
						kind: s2.kind,
						chapter: s2.chapter,
						summary: s2.summary,
						source: 'ZZZ wiki',
						link: s2.url,
					}));
			},
		},
		{
			name: 'compare_investments',
			description:
				'Compare pulling a new agent, another Mindscape, or a signature W-Engine by endgame gain per 100 expected pulls. Mindscape and W-Engine gains are flat estimates (say so).',
			input: obj(
				{
					options: {
						type: 'array',
						items: obj(
							{ kind: { type: 'string', enum: ['agent', 'mindscape', 'weapon'] }, agent: { type: 'string' } },
							['kind', 'agent'],
						),
						minItems: 1,
						maxItems: 6,
					},
				},
				['options'],
			),
			run: async (args) => {
				const opts = (
					args as { options: { kind: 'agent' | 'mindscape' | 'weapon'; agent: string }[] }
				).options.map((o) => {
					const id = resolveId(x(), o.agent);
					const owned = x().owned.get(id);
					const label =
						o.kind === 'agent'
							? name(id)
							: o.kind === 'weapon'
								? `${name(id)}'s signature W-Engine`
								: `${name(id)} M${(owned?.rank ?? -1) + 1}`;
					return { kind: o.kind, id, label };
				});
				return compareInvestments(
					opts,
					x(),
					currentPity(db, profileId, game),
					approvedInvestments(db, game),
				).map((r) => ({
					option: r.label,
					gain: r.gain,
					expectedPulls: r.expectedPulls,
					gainPer100Pulls: r.per100,
					teamsHelped: r.teams,
					estimate: r.estimate,
				}));
			},
		},
		{
			name: 'upcoming_banners',
			description: 'Banners that are live or announced: featured agents or W-Engines, start and end (UTC).',
			input: obj({}),
			run: async () => {
				const now = new Date().toISOString();
				const weapons = new Map(
					db
						.select({ id: t.weapons.id, name: t.weapons.name })
						.from(t.weapons)
						.where(eq(t.weapons.game, game))
						.all()
						.map((w) => [w.id, w.name]),
				);
				return db
					.select()
					.from(t.banners)
					.where(and(eq(t.banners.game, game), gt(t.banners.endAt, now)))
					.orderBy(asc(t.banners.endAt))
					.all()
					.map((b) => ({
						channel: b.channelName,
						kind: b.kind,
						featured: b.featuredIds.map((id) => (b.kind === 'weapon' ? (weapons.get(id) ?? id) : name(id))),
						start: b.startAt ?? 'with the version update',
						end: b.endAt,
						rerun: b.isRerun,
					}));
			},
		},
	];
}

const round = (p: number) => Math.round(p * 10_000) / 10_000;
