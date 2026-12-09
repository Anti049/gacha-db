// Small text helpers shared by the ZZZ parsers: HTML → plain text, name normalisation and matching.

/** Strip HTML and HoYoWiki's inline markup (<color=…>, <span>) into readable text, keeping line breaks. */
export function plain(s = ''): string {
	return s
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/p>/gi, '\n')
		.replace(/<\/?color[^>]*>/gi, '')
		.replace(/<[^>]+>/g, '')
		.replace(/&#34;|&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&nbsp;| /g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/[ \t]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Names compared across sources: lowercase letters and digits only. */
export const norm = (s: string) =>
	s
		.normalize('NFKD')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

/** URL-ish slug for ids built from names (events have no shared id across sources). */
export const slug = (s: string) =>
	s
		.normalize('NFKD')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');

/**
 * In-game short names whose wiki or community name no rule can derive. Keys and values are both
 * normalised before comparing, so either spelling finds the other.
 */
export const ALIASES: Record<string, string> = {
	Nekomata: 'Nekomiya Mana',
	Lucy: 'Luciana de Montefio',
	Rina: 'Alexandrina Sebastiane',
	'Orphie & Magus': 'Orphie Magnusson & "Magus"',
};

export interface Named {
	id: string;
	name: string;
	fullName?: string;
}

/**
 * Finds the known record a name refers to. Tries, in order: an alias, an exact match on name or full name,
 * a prefix match either way ("Severian" ↔ "Severian Lowell"), and the name as one word of a full name.
 * Returns undefined rather than guessing when nothing matches.
 */
export function matchName<T extends Named>(name: string, known: T[]): T | undefined {
	const n = norm(name);
	if (!n) return undefined;
	const alias = Object.entries(ALIASES).find(([a, b]) => norm(a) === n || norm(b) === n);
	const wanted = alias ? [norm(alias[0]), norm(alias[1])] : [n];
	const names = (k: T) => [norm(k.name), ...(k.fullName ? [norm(k.fullName)] : [])];
	return (
		known.find((k) => names(k).some((x) => wanted.includes(x))) ??
		known.find((k) => names(k).some((x) => x.length > 2 && (x.startsWith(n) || n.startsWith(x)))) ??
		known.find((k) =>
			[k.name, k.fullName ?? ''].some((full) => full.split(/\s+/).some((part) => norm(part) === n)),
		) ??
		// The incoming name is a full name that contains a known short name as one word ("Hoshimi Miyabi").
		known.find((k) => name.split(/\s+/).some((part) => norm(part) === norm(k.name)))
	);
}

/** Parses "1,234" / "×60" / "x 3" into a number. */
export const toNumber = (s: string) => Number(s.replace(/[^\d.]/g, ''));
