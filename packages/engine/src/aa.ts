// Additional Ability conditions. ZZZ agents unlock their Additional Ability when another squad member
// meets a condition written in plain text on HoYoWiki, e.g. "When another character in your squad is an
// Anomaly character or shares the same Faction:". parseAA turns that text into a structured condition;
// aaMet checks it against a team. Text no pattern understands is marked unparsed (counted as not met).

/** Any one of these being true for another member meets the condition (the text joins them with "or"). */
export interface AACondition {
	roles?: string[]; // another member has one of these specialties
	sameFaction?: boolean;
	sameAttribute?: boolean;
	attributes?: string[]; // another member has one of these attributes
	unparsed?: boolean; // no pattern matched: not met, and listed by `cli.ts aa-unparsed`
}

const ROLES = ['Attack', 'Stun', 'Anomaly', 'Support', 'Defense', 'Rupture', 'Armorer'];
const ATTRIBUTES = ['Physical', 'Fire', 'Ice', 'Electric', 'Ether', 'Wind', 'Lumiflux'];

/** Parses the condition part (before the first colon) of an Additional Ability text. */
export function parseAA(text: string | undefined): AACondition {
	if (!text) return { unparsed: true };
	const condition = (text.split(':')[0] ?? text).replace(/\s+/g, ' ');
	if (!/another character|other character|squad|team/i.test(condition)) return { unparsed: true };
	const out: AACondition = {};
	// "is an Anomaly character", "is a Stun or Support character": every specialty named.
	const roles = ROLES.filter((r) => new RegExp(`\\b${r}\\b`, 'i').test(condition));
	if (roles.length) out.roles = roles;
	if (/same faction/i.test(condition)) out.sameFaction = true;
	if (/same attribute/i.test(condition)) out.sameAttribute = true;
	// "is a Fire character": attribute names (checked separately so "Attack" is never read as one).
	const attributes = ATTRIBUTES.filter((a) => new RegExp(`\\b${a}\\b`, 'i').test(condition));
	if (attributes.length) out.attributes = attributes;
	return Object.keys(out).length ? out : { unparsed: true };
}

/** The minimum a team member needs for these checks. */
export interface AAMember {
	id: string;
	role: string;
	attribute: string;
	faction?: string | null;
	aa: AACondition;
}

/** True when any other member of the team satisfies this member's condition. */
export function aaMet(member: AAMember, team: AAMember[]): boolean {
	const c = member.aa;
	if (c.unparsed) return false;
	return team.some(
		(o) =>
			o.id !== member.id &&
			((c.roles?.includes(o.role) ?? false) ||
				(c.sameFaction === true && !!o.faction && o.faction === member.faction) ||
				(c.sameAttribute === true && o.attribute === member.attribute) ||
				(c.attributes?.includes(o.attribute) ?? false)),
	);
}
