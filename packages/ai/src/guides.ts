// Guide drafts (Phase 9C): "How to play <agent>" from the agent's official kit text, and "<team> rotation"
// from the team's members, roles, Additional Abilities and the engine's lead rule. Drafts are saved with
// status "draft" and shown as AI DRAFT · NEEDS REVIEW until an admin approves them on the Guides page.
import { type KitAgent, kitText } from './extract';

/** The guides row key of an agent's AI "How to play" draft. */
export const AGENT_GUIDE_KEY = (id: string) => `howto:${id}`;

export const GUIDE_SYSTEM = `You write short, practical Zenless Zone Zero guides from the official kit text you are given.
Use only that text: do not invent numbers, skill names, Mindscape effects or team mates that are not in it.
Write in plain markdown: a one-paragraph overview, then a numbered rotation of 3 to 6 steps, then up to 3 bullet tips.
No headings above level 3. Keep it under 250 words.`;

/** The prompt for one agent's "How to play" draft. */
export function agentGuidePrompt(agent: KitAgent): string {
	return [
		`Agent: ${agent.name} (${agent.attribute}, ${agent.role}${agent.faction ? `, ${agent.faction}` : ''})`,
		'Official kit text:',
		kitText(agent.kit),
		'',
		`Write "How to play ${agent.name}".`,
	].join('\n');
}

export const ROTATION_SYSTEM = `You write a Zenless Zone Zero team rotation from the facts you are given.
Use only those facts: the members in order, their specialties, which Additional Abilities are on, and the lead rule.
Write a numbered list of 3 to 5 steps naming who is on field and why, then one sentence on what to avoid.
Plain markdown, under 150 words, no headings.`;

export interface RotationFacts {
	members: { name: string; role: string; attribute: string; aa: string | null; aaOn: boolean }[];
	lead: string | null;
	clashes: string[];
}

/** The prompt for one team's rotation draft. */
export function rotationPrompt(f: RotationFacts): string {
	return [
		'Team, lead first:',
		...f.members.map(
			(m, i) =>
				`${i + 1}. ${m.name} — ${m.attribute} ${m.role}${m.aa ? `; Additional Ability (${m.aaOn ? 'on' : 'off'}): ${m.aa}` : ''}`,
		),
		...(f.lead ? [`Lead rule: ${f.lead}`] : []),
		...(f.clashes.length ? [`Clashes to avoid: ${f.clashes.join('; ')}`] : []),
		'',
		'Write the rotation.',
	].join('\n');
}

export const INVEST_SYSTEM = `You estimate what Zenless Zone Zero Mindscapes and a signature W-Engine add to an agent's teams, from the official kit text you are given.
Team scores run from about 50 to 100. Give each investment the points it adds to one endgame team that uses this agent: usually 0 to 6, at most 15 for a rank that changes how the agent plays.
Reply with JSON only, no prose: {"M1":{"gain":number,"why":"short reason"},"M2":…,"M6":…,"W":…}. Use only ranks present in the kit text; W is the signature W-Engine.`;

/** The prompt for one agent's investment values. */
export function investPrompt(agent: KitAgent, signature: string | null): string {
	return [
		`Agent: ${agent.name} (${agent.attribute}, ${agent.role})`,
		`Signature W-Engine: ${signature ?? 'unknown'}`,
		'Official kit text:',
		kitText(agent.kit),
	].join('\n');
}

export interface InvestProposal {
	investment: string;
	gain: number;
	why: string;
}

/** Valid proposals from the model's reply: known keys only, gains clamped to 0–15, reasons cut short. */
export function parseInvest(reply: string): InvestProposal[] {
	const json = reply.match(/\{[\s\S]*\}/)?.[0];
	if (!json) return [];
	let obj: Record<string, { gain?: unknown; why?: unknown }>;
	try {
		obj = JSON.parse(json);
	} catch {
		return [];
	}
	return Object.entries(obj).flatMap(([k, v]) => {
		if (!/^(M[1-6]|W)$/.test(k) || typeof v?.gain !== 'number' || !Number.isFinite(v.gain)) return [];
		return [
			{
				investment: k,
				gain: Math.round(Math.min(15, Math.max(0, v.gain)) * 10) / 10,
				why: String(v.why ?? '').slice(0, 200),
			},
		];
	});
}

// ── Event stage notes (Phase 9D.5) ──

/** The source key of an event's AI stage notes. */
export const EVENT_GUIDE_KEY = (eventId: string) => `ai:event:${eventId}`;

export const EVENT_SYSTEM = `You write short stage notes for one Zenless Zone Zero event from the wiki text you are given.
Use only that text: do not invent stages, enemies, puzzle answers, rewards or numbers that are not in it.
Write a numbered list of up to 6 notes, one per stage or step the text describes, each one sentence on what to bring or do.
If the text describes no stages (a login bonus, a shop), write one sentence saying so. No headings. Under 160 words.`;

export interface EventFacts {
	name: string;
	requirements: string | null;
	summary: string | null;
	sections: { heading: string; text: string }[];
}

/** The prompt for one event's notes: its unlock requirement and the wiki sections, trimmed to stay small. */
export function eventPrompt(e: EventFacts): string {
	return [
		`Event: ${e.name}`,
		e.requirements ? `Unlock: ${e.requirements}` : '',
		e.summary ? `Summary: ${e.summary}` : '',
		'Wiki text:',
		...e.sections.slice(0, 8).map((s) => `## ${s.heading}\n${s.text.slice(0, 1200)}`),
		'',
		`Write the stage notes for "${e.name}".`,
	]
		.filter(Boolean)
		.join('\n');
}
