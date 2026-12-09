// Interface language (Phase 9D.6): interface text lives in one JSON message file per language; a missing key
// falls back to English, so a new language can be added a file at a time. Game text (names, kits, notices)
// comes from the sources in English for now. The choice is a cookie, so it follows you across game subdomains.
import en from './en.json';
import ja from './ja.json';

export const LANGS = { en, ja } as const;
export type Lang = keyof typeof LANGS;
export const LANG_COOKIE = 'gp_lang';
/** Short labels for the rail's language button. */
export const LANG_LABEL: Record<Lang, string> = { en: 'EN', ja: 'JA' };

export const isLang = (x: unknown): x is Lang => typeof x === 'string' && x in LANGS;

/** The message for a key in a language, with {name} placeholders filled from vars. */
export function t(lang: Lang, key: keyof typeof en, vars: Record<string, string> = {}): string {
	const msg = (LANGS[lang] as Record<string, string>)[key] ?? en[key] ?? key;
	return msg.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
}

/** The next language for the rail button (it cycles through the list). */
export function nextLang(lang: Lang): Lang {
	const all = Object.keys(LANGS) as Lang[];
	return all[(all.indexOf(lang) + 1) % all.length] ?? 'en';
}
