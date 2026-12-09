// MediaWiki wikitext → plain text, for the ZZZ Fandom wiki (Phase 9C). Small on purpose: templates are read
// for their parameters or dropped, links keep their label, and formatting is removed. Nothing here fetches.

/** One template call: its name and parameters (named, plus positional as "1", "2", …). */
export interface Template {
	name: string;
	params: Record<string, string>;
	/** Offsets of the whole call in the source text. */
	start: number;
	end: number;
}

/**
 * Every top-level template call in `text` (nested ones stay inside their parent's parameters). Parameters
 * split on "|" only at the top nesting level, so links and inner templates in a value survive.
 */
export function templates(text: string, name?: string): Template[] {
	const out: Template[] = [];
	let i = 0;
	while (i < text.length) {
		const open = text.indexOf('{{', i);
		if (open < 0) break;
		const close = matchClose(text, open);
		if (close < 0) break;
		const inner = text.slice(open + 2, close);
		const parts = splitTop(inner);
		const tname = (parts.shift() ?? '').trim();
		const params: Record<string, string> = {};
		let pos = 1;
		for (const p of parts) {
			const eq = topEquals(p);
			if (eq >= 0) params[p.slice(0, eq).trim()] = p.slice(eq + 1).trim();
			else params[String(pos++)] = p.trim();
		}
		if (!name || tname.toLowerCase() === name.toLowerCase())
			out.push({ name: tname, params, start: open, end: close + 2 });
		i = close + 2;
	}
	return out;
}

/** Index of the "}}" that closes the "{{" at `open`, or -1. */
function matchClose(text: string, open: number): number {
	let depth = 0;
	for (let i = open; i < text.length - 1; i++) {
		if (text[i] === '{' && text[i + 1] === '{') {
			depth++;
			i++;
		} else if (text[i] === '}' && text[i + 1] === '}') {
			depth--;
			i++;
			if (depth === 0) return i - 1;
		}
	}
	return -1;
}

/** Splits on "|" outside nested {{…}} and [[…]]. */
function splitTop(s: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let cur = '';
	for (let i = 0; i < s.length; i++) {
		const two = s.slice(i, i + 2);
		if (two === '{{' || two === '[[') {
			depth++;
			cur += two;
			i++;
		} else if ((two === '}}' || two === ']]') && depth > 0) {
			depth--;
			cur += two;
			i++;
		} else if (s[i] === '|' && depth === 0) {
			out.push(cur);
			cur = '';
		} else cur += s[i];
	}
	out.push(cur);
	return out;
}

/** Index of the first "=" outside nested markup, or -1 (a positional parameter). */
function topEquals(s: string): number {
	let depth = 0;
	for (let i = 0; i < s.length; i++) {
		const two = s.slice(i, i + 2);
		if (two === '{{' || two === '[[') {
			depth++;
			i++;
		} else if (two === '}}' || two === ']]') {
			depth--;
			i++;
		} else if (s[i] === '=' && depth === 0) return i;
	}
	return -1;
}

/** Templates whose text is worth keeping inline: their first parameter (or a named one) replaces the call. */
const INLINE: Record<string, string> = {
	color: '2',
	item: '1',
	w: '1',
	tt: '1',
	'black screen': '1',
	description: '1',
	quote: '1',
	nowrap: '1',
};

/**
 * Wikitext → readable plain text: links keep their label, inline templates keep their text, other
 * templates, references, comments, files and tables go, and bold/italics are dropped.
 */
export function wikiPlain(s = ''): string {
	let t = s.replace(/<!--[\s\S]*?-->/g, '');
	t = t.replace(/<ref[^>]*\/>/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '');
	t = t.replace(/<gallery[\s\S]*?<\/gallery>/g, '');
	// Replace templates from the inside out so nested ones resolve first.
	for (let guard = 0; guard < 20 && t.includes('{{'); guard++) {
		const next = t.replace(/\{\{([^{}]*)\}\}/g, (_m, inner: string) => {
			const parts = inner.split('|');
			const key = (parts[0] ?? '').trim().toLowerCase();
			const pick = INLINE[key];
			if (!pick) return '';
			const pos = Number(pick);
			const positional = parts.slice(1).filter((p) => !p.includes('='));
			return (positional[pos - 1] ?? positional[0] ?? '').trim();
		});
		if (next === t) break;
		t = next;
	}
	t = t.replace(/\{\|[\s\S]*?\|\}/g, ''); // tables
	t = t.replace(/\[\[(?:File|Image|Category):[^\]]*\]\]/gi, '');
	t = t.replace(/\[\[[a-z-]{2,5}:[^\]]*\]\]/g, ''); // interlanguage links
	t = t.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[([^\]]*)\]\]/g, '$1');
	t = t.replace(/\[https?:\/\/\S+\s([^\]]+)\]/g, '$1').replace(/\[https?:\/\/\S+\]/g, '');
	t = t.replace(/'''''|'''|''/g, '');
	t = t.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(center|big|small|span|div|sup|sub|u|s|i|b)[^>]*>/gi, '');
	t = t.replace(/<[^>]+>/g, '');
	t = t
		.replace(/&mdash;/g, '—')
		.replace(/&ndash;/g, '–')
		.replace(/&nbsp;/g, ' ')
		.replace(/&amp;/g, '&');
	t = t
		.replace(/^[:;]+\s*/gm, '')
		.replace(/^\*+\s*/gm, '• ')
		.replace(/^#+\s*/gm, '• ');
	t = t.replace(/^-{4,}$/gm, '');
	return t
		.replace(/[ \t]+/g, ' ')
		.replace(/ *\n */g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Sections by "== Heading ==" (level 2 and 3), each with its raw wikitext; text before the first is "". */
export function sections(text: string): { heading: string; level: number; body: string }[] {
	const out: { heading: string; level: number; body: string }[] = [];
	const re = /^(={2,3})\s*([^=\n]+?)\s*\1\s*$/gm;
	let last = { heading: '', level: 1, start: 0 };
	for (const m of text.matchAll(re)) {
		out.push({ heading: last.heading, level: last.level, body: text.slice(last.start, m.index) });
		last = { heading: m[2] ?? '', level: (m[1] ?? '==').length, start: (m.index ?? 0) + m[0].length };
	}
	out.push({ heading: last.heading, level: last.level, body: text.slice(last.start) });
	return out;
}

/** The first prose paragraph: the opening text with templates removed, as plain text. */
export function firstParagraph(text: string): string {
	let lead = sections(text)[0]?.body ?? text;
	// Drop every template that starts a line (infoboxes, tabs, notices, descriptions) by its real extent, so
	// nested templates never leave fragments behind; inline templates inside sentences go through wikiPlain.
	for (const t of templates(lead).reverse()) {
		if (t.start === 0 || lead[t.start - 1] === '\n') lead = lead.slice(0, t.start) + lead.slice(t.end);
	}
	const paras = wikiPlain(lead)
		.split(/\n{2,}|\n/)
		.map((p) => p.trim())
		.filter((p) => p.length > 30 && !p.startsWith('•'));
	return paras[0] ?? '';
}

/** "Foo; Bar; Baz" or "Foo, Bar" list values from infoboxes → trimmed names. */
export const listValue = (v = '') =>
	wikiPlain(v)
		.split(/[;,]\s*/)
		.map((x) => x.trim())
		.filter(Boolean);
