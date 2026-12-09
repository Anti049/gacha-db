// Rule and Additional Ability extraction (Phase 9.3). The model reads one agent's kit and proposes pair
// rules, kit tags and (when the parser could not read it) the AA condition, each with the exact sentence
// it relied on. Everything is validated here: bad JSON, a quote that is not in the kit, an unknown agent
// or an unknown tag shape is dropped. Nothing proposed changes a score until a person approves it.
import type { CharacterKit } from '@gp/core';
import type { AACondition } from '@gp/engine';
import { z } from 'zod';

export const MAX_POINTS = 20;
const ROLES = ['Attack', 'Stun', 'Anomaly', 'Support', 'Defense', 'Rupture', 'Armorer'] as const;
const ATTRIBUTES = ['Physical', 'Fire', 'Ice', 'Electric', 'Ether', 'Wind', 'Lumiflux'] as const;

const Quote = z.string().trim().min(8).max(400);
/** A reason to show the reviewer: one sentence, shortened (at a word) rather than rejected when long. */
const Why = z
	.string()
	.trim()
	.min(3)
	.transform((w) => (w.length <= 200 ? w : `${w.slice(0, 199).replace(/\s+\S*$/, '')}…`));
const AA = z.object({
	roles: z.array(z.enum(ROLES)).optional(),
	sameFaction: z.boolean().optional(),
	sameAttribute: z.boolean().optional(),
	attributes: z.array(z.enum(ATTRIBUTES)).optional(),
	quote: Quote,
});
const Tag = z.object({ tag: z.string().regex(/^(needs|gives|role):[a-z][a-z-]*$/), why: Why, quote: Quote });
const Pair = z.object({ with: z.string().trim().min(1), points: z.number(), why: Why, quote: Quote });
/**
 * The reply's outline. Each item is checked on its own afterwards (parseExtraction), so one bad
 * proposal is dropped with its reason instead of taking the whole reply with it.
 */
export const ExtractionSchema = z.object({
	aaCondition: z.unknown().optional(),
	tags: z.array(z.unknown()).default([]),
	pairs: z.array(z.unknown()).default([]),
});

export interface KitAgent {
	id: string;
	name: string;
	role: string;
	attribute: string;
	faction?: string | null;
	kit?: CharacterKit | null;
}

/** The kit text the model sees and the quotes are checked against: AA, then skills, then Mindscapes. */
export function kitText(kit: CharacterKit | null | undefined): string {
	if (!kit) return '';
	const parts: string[] = [];
	if (kit.additionalAbility) parts.push(`Additional Ability: ${kit.additionalAbility}`);
	for (const s of kit.skills ?? []) parts.push(`${s.group} — ${s.name}: ${s.text}`);
	for (const m of kit.mindscapes ?? []) parts.push(`Mindscape — ${m.name}: ${m.text}`);
	return parts.join('\n\n').slice(0, 12_000);
}

/** Whitespace-insensitive comparison, so a quote that re-wraps a line still counts as exact. */
const squash = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
export const quoteInKit = (quote: string, kit: string) => squash(kit).includes(squash(quote));

export const EXTRACTION_SYSTEM = `You read Zenless Zone Zero agent kits and propose team-building rules for a planner.
Reply with ONE JSON object and nothing else:
{"aaCondition": {"roles"?: [...], "sameFaction"?: bool, "sameAttribute"?: bool, "attributes"?: [...], "quote": "..."} | null,
 "tags": [{"tag": "needs:<thing>" | "gives:<thing>", "why": "...", "quote": "..."}],
 "pairs": [{"with": "<agent name>", "points": <-20..20>, "why": "...", "quote": "..."}]}
Rules:
- "quote" must be copied exactly from the kit text you were given. No quote, no proposal.
- aaCondition: only if asked for it; describe what ANOTHER squad member must be for the Additional Ability to activate.
- tags: lowercase words joined by hyphens, e.g. needs:disorder, gives:ice-res-shred, needs:stun.
- why: one short sentence (under 200 characters).
- pairs: only with agents named in the kit text or listed under "Other agents"; positive points for synergy, negative for a clash. Most kits need 0–3 pairs.
- Specialties: ${ROLES.join(', ')}. Attributes: ${ATTRIBUTES.join(', ')}.
- Never invent numbers about damage; this is about who works together.`;

/** The user message for one agent: its kit, plus the agents it mentions (name, specialty, attribute). */
export function extractionPrompt(agent: KitAgent, all: KitAgent[], wantAA: boolean): string {
	const text = kitText(agent.kit);
	const mentioned = all.filter(
		(o) =>
			o.id !== agent.id &&
			o.name.length > 2 &&
			new RegExp(`\\b${o.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text),
	);
	return [
		`Agent: ${agent.name} (${agent.role}, ${agent.attribute}${agent.faction ? `, ${agent.faction}` : ''})`,
		wantAA
			? 'The parser could not read this Additional Ability: include aaCondition.'
			: 'The Additional Ability is already understood: set aaCondition to null.',
		`Other agents: ${mentioned.length ? mentioned.map((o) => `${o.name} (${o.role}, ${o.attribute})`).join('; ') : 'none named in the kit'}`,
		'Kit text:',
		text,
	].join('\n');
}

export interface Proposal {
	kind: 'synergy' | 'anti' | 'tag' | 'aa';
	a: string;
	b: string;
	points: number;
	why: string;
	quote: string;
}

/**
 * Pulls the JSON object out of a reply: the whole reply if it is JSON, else a ```json fenced block, else
 * from the first "{" to the last "}" (text around it). <think>…</think> blocks from local models are ignored.
 */
export function jsonFromReply(reply: string): unknown {
	const clean = reply.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
	try {
		return JSON.parse(clean);
	} catch {
		// Not bare JSON: look for it inside.
	}
	const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1];
	if (fenced !== undefined)
		try {
			return JSON.parse(fenced);
		} catch {
			// A fence that isn't the JSON (e.g. a quoted snippet): fall through.
		}
	return JSON.parse(clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1));
}

/** Drop reasons meaning the reply itself was unusable (not "this proposal failed a check"): retry later. */
export const UNREADABLE = ['reply was not JSON', 'reply was cut off at the token limit'];

/**
 * Validates a model reply for one agent and turns it into rule proposals. Returns the proposals and why
 * anything was dropped (kept for the log).
 */
export function parseExtraction(
	reply: string,
	agent: KitAgent,
	all: KitAgent[],
): { proposals: Proposal[]; dropped: string[] } {
	const dropped: string[] = [];
	let raw: unknown;
	try {
		raw = jsonFromReply(reply);
	} catch {
		return { proposals: [], dropped: ['reply was not JSON'] };
	}
	const parsed = ExtractionSchema.safeParse(raw);
	if (!parsed.success)
		return { proposals: [], dropped: [`reply failed the schema: ${parsed.error.issues[0]?.message ?? ''}`] };
	const text = kitText(agent.kit);
	const out: Proposal[] = [];
	const quoted = (q: string, what: string) => {
		if (quoteInKit(q, text)) return true;
		dropped.push(`${what}: quote not in the kit`);
		return false;
	};
	/** Checks one item; a failure is dropped with its first issue, the rest of the reply still counts. */
	const check = <T>(schema: z.ZodType<T>, item: unknown, what: string): T | null => {
		const r = schema.safeParse(item);
		if (r.success) return r.data;
		const issue = r.error.issues[0];
		dropped.push(`${what}: ${issue?.path.join('.') || 'item'} ${issue?.message ?? 'invalid'}`);
		return null;
	};
	const aa = parsed.data.aaCondition ? check(AA, parsed.data.aaCondition, 'aaCondition') : null;
	if (aa && quoted(aa.quote, 'aaCondition')) {
		const { quote, ...cond } = aa;
		if (Object.keys(cond).length)
			out.push({
				kind: 'aa',
				a: agent.id,
				b: JSON.stringify(cond as AACondition),
				points: 0,
				why: 'Additional Ability condition',
				quote,
			});
		else dropped.push('aaCondition: empty');
	}
	for (const [i, item] of parsed.data.tags.entries()) {
		const tg = check(Tag, item, `tag ${i + 1}`);
		if (tg && quoted(tg.quote, `tag ${tg.tag}`))
			out.push({ kind: 'tag', a: agent.id, b: tg.tag, points: 0, why: tg.why, quote: tg.quote });
	}
	for (const [i, item] of parsed.data.pairs.entries()) {
		const p = check(Pair, item, `pair ${i + 1}`);
		if (!p) continue;
		const other = resolveAgent(p.with, all);
		if (!other || other.id === agent.id) {
			dropped.push(`pair with ${p.with}: unknown agent`);
			continue;
		}
		if (!quoted(p.quote, `pair with ${p.with}`)) continue;
		const points = Math.round(Math.max(-MAX_POINTS, Math.min(MAX_POINTS, p.points)));
		if (!points) {
			dropped.push(`pair with ${p.with}: 0 points`);
			continue;
		}
		out.push({
			kind: points > 0 ? 'synergy' : 'anti',
			a: agent.id,
			b: other.id,
			points,
			why: p.why,
			quote: p.quote,
		});
	}
	return { proposals: out, dropped };
}

/** An agent by id, name or full name (case-insensitive). */
export function resolveAgent(nameOrId: string, all: KitAgent[]): KitAgent | undefined {
	const q = nameOrId.trim().toLowerCase();
	return (
		all.find((c) => c.id === nameOrId) ??
		all.find((c) => c.name.toLowerCase() === q || c.kit?.fullName?.toLowerCase() === q)
	);
}
