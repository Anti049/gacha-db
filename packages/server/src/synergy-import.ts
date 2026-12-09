// Synergy lists pasted by an admin (e.g. a guide site's "Synergies" section for one agent). Only the
// structure is kept: which agents are named, and in which group. The first group is the guide's top
// partners and gets the strongest rule, later groups less. Every pair goes to the rule review queue as a
// proposal with a reason written here, never the guide's prose, plus where it came from.
import { matchName } from '@gp/adapter-zzz';
import type { GameId, Provenance } from '@gp/core';
import { type Db, t } from '@gp/db';
import { and, eq, or } from 'drizzle-orm';

/** Points by group: the guide's first group, second, third, fourth, and any later one. */
export const GROUP_POINTS = [12, 9, 6, 4, 3];
const GROUP_WHY = ['a top partner', 'a strong partner', 'a good partner', 'a workable partner', 'an option'];

export interface Named {
	id: string;
	name: string;
	fullName?: string;
}
export interface SynergyGroup {
	rank: number; // 0 = first group
	ids: string[];
}
export interface ParsedSynergy {
	groups: SynergyGroup[];
	/** Linked or listed names that match no known agent (shown so a typo or new agent is noticed). */
	unknown: string[];
	/** Hosts of the links in the paste, for provenance (e.g. "www.prydwen.gg"). */
	hosts: string[];
}

/** Lines that start a new group: markdown/HTML-copied bullets, or a numbered list. */
const BULLET = /^\s*(?:[*•‣◦-]|\d+[.)])\s+/;
const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

/**
 * Reads a pasted synergy section. Each bullet (or each line with " - " after the names) is a group; its
 * agents are the linked names before the dash, or, in plain copied text, the known names found there.
 * The subject itself is skipped, and an agent named in two groups keeps its first (stronger) one.
 */
export function parseSynergyList(text: string, subjectId: string, known: Named[]): ParsedSynergy {
	const hosts = new Set<string>();
	// One entry per group. With bullets, each bullet starts one and other lines continue it (wrapped
	// text). Without any (plain copied text), a line with " - " after the names starts one; with neither,
	// every line is its own group.
	const lines = text.split(/\r?\n/).filter((l) => l.trim());
	const DASH = /\s[-–—]\s/;
	const mode = lines.some((l) => BULLET.test(l))
		? 'bullet'
		: lines.some((l) => DASH.test(l))
			? 'dash'
			: 'line';
	const starts = (l: string) => (mode === 'bullet' ? BULLET.test(l) : mode === 'dash' ? DASH.test(l) : true);
	const entries: string[] = [];
	for (const line of lines) {
		if (starts(line) || !entries.length) entries.push(line.replace(BULLET, ''));
		else entries[entries.length - 1] += ` ${line.trim()}`;
	}
	const seen = new Set<string>([subjectId]);
	const unknown: string[] = [];
	const groups: SynergyGroup[] = [];
	for (const entry of entries) {
		// The names come before the first dash that separates them from the write-up.
		const dash = entry.search(/\s[-–—]\s/);
		const head = dash >= 0 ? entry.slice(0, dash) : entry;
		const names = [...head.matchAll(LINK)].map((m) => {
			try {
				hosts.add(new URL(m[2] as string).host);
			} catch {
				// Not a URL after all: the name still counts.
			}
			return (m[1] as string).trim();
		});
		const ids: string[] = [];
		if (names.length)
			for (const n of names) {
				const c = matchName(n, known);
				if (!c) unknown.push(n);
				else if (!seen.has(c.id)) ids.push(c.id);
				if (c) seen.add(c.id);
			}
		// Plain text: every known agent named in the head, longest names first so "Jane Doe" beats "Jane".
		else
			for (const c of namesIn(head, known)) {
				if (!seen.has(c.id)) ids.push(c.id);
				seen.add(c.id);
			}
		if (ids.length) groups.push({ rank: groups.length, ids });
	}
	return { groups, unknown, hosts: [...hosts] };
}

/** Known agents whose name or full name appears in the text as whole words, in order of appearance. */
function namesIn(text: string, known: Named[]): Named[] {
	const found: { at: number; c: Named }[] = [];
	let rest = text;
	const forms = known
		.flatMap((c) =>
			[c.name, c.fullName].filter((n): n is string => !!n && n.length > 2).map((n) => ({ n, c })),
		)
		.sort((a, b) => b.n.length - a.n.length);
	for (const { n, c } of forms) {
		const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
		const m = re.exec(rest);
		if (!m) continue;
		found.push({ at: m.index, c });
		rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length); // used up
	}
	return found.sort((a, b) => a.at - b.at).map((f) => f.c);
}

/**
 * Files the parsed groups as proposed synergy rules for `subjectId`. A pair that already has a synergy
 * or anti rule (either way round, any status) is skipped: approved stays approved, rejected stays
 * rejected. Returns how many were proposed and skipped.
 */
export function proposeSynergies(
	db: Db,
	game: GameId,
	subjectId: string,
	parsed: ParsedSynergy,
	source: { name: string; url?: string },
): { proposed: number; skipped: number } {
	const subject = db
		.select({ name: t.characters.name })
		.from(t.characters)
		.where(and(eq(t.characters.game, game), eq(t.characters.id, subjectId)))
		.get();
	if (!subject) throw new Error('Unknown agent');
	const provenance: Provenance = {
		source: `guide:${source.name}`,
		fetchedAt: new Date().toISOString(),
		confidence: 'estimate',
		...(source.url ? { url: source.url } : {}),
	};
	let proposed = 0;
	let skipped = 0;
	for (const g of parsed.groups)
		for (const b of g.ids) {
			const pair = or(
				and(eq(t.rules.a, subjectId), eq(t.rules.b, b)),
				and(eq(t.rules.a, b), eq(t.rules.b, subjectId)),
			);
			const exists = db
				.select({ id: t.rules.id })
				.from(t.rules)
				.where(and(eq(t.rules.game, game), or(eq(t.rules.kind, 'synergy'), eq(t.rules.kind, 'anti')), pair))
				.get();
			if (exists) {
				skipped++;
				continue;
			}
			const rank = Math.min(g.rank, GROUP_POINTS.length - 1);
			db.insert(t.rules)
				.values({
					game,
					kind: 'synergy',
					a: subjectId,
					b,
					points: GROUP_POINTS[rank] as number,
					why: `Listed as ${GROUP_WHY[rank]} for ${subject.name} in a synergy guide`,
					status: 'proposed',
					origin: 'guide',
					quote: null,
					provenance,
				})
				.run();
			proposed++;
		}
	return { proposed, skipped };
}
