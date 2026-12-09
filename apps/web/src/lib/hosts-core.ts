// Per-game subdomain logic without SvelteKit imports, so it is unit-testable; hosts.ts binds it to the env.
// zzz.<root>/team is served by the /zzz/team route. An empty root means plain path URLs (/zzz/team).

import type { GameId } from '@gp/core';

/** Subdomain → game id. The only place the short names appear. */
export const SUBDOMAINS: Record<string, GameId> = {
	zzz: 'zzz',
	gi: 'genshin',
	hsr: 'hsr',
	ae: 'endfield',
	wuwa: 'wuwa',
	sp: 'silverpalace',
};
const SUB_OF = Object.fromEntries(Object.entries(SUBDOMAINS).map(([sub, game]) => [game, sub])) as Record<
	GameId,
	string
>;

/** e.g. 'gacha-db.moe', or 'localhost:5173' to try subdomains in development. */
let root = '';
/** Sets the root domain (hosts.ts does this once from PUBLIC_ROOT_DOMAIN; tests set it directly). */
export const setRootDomain = (r: string) => {
	root = r;
};
export const rootDomain = () => root;
const hostname = (host: string) => host.split(':')[0] ?? host;
const scheme = () => (hostname(rootDomain()) === 'localhost' ? 'http' : 'https');

/** The game a host belongs to, or null for the bare root (and for any host when subdomains are off). */
export function gameFromHost(host: string): GameId | null {
	const root = hostname(rootDomain());
	const h = hostname(host);
	if (!root || !h.endsWith(`.${root}`)) return null;
	return SUBDOMAINS[h.slice(0, -root.length - 1)] ?? null;
}

/** Link to a page of a game: absolute on its subdomain when subdomains are on, else /<game><path>. */
export function gameUrl(game: GameId, path = '/'): string {
	return rootDomain()
		? `${scheme()}://${SUB_OF[game]}.${rootDomain()}${path}`
		: `/${game}${path === '/' ? '' : path}`;
}

/** Link to a shared page (Accounts, Settings, Admin, the hub). */
export const rootUrl = (path = '/') => (rootDomain() ? `${scheme()}://${rootDomain()}${path}` : path);

/** Every game the app knows; `enabled` ones have an adapter, the rest show "coming soon". */
export const GAMES: { id: GameId; name: string; short: string; enabled: boolean; color: string }[] = [
	// Order and colours from the mockups' sidebar (Main.dc.html).
	{ id: 'zzz', name: 'Zenless Zone Zero', short: 'ZZZ', enabled: true, color: '#D4F34A' },
	{ id: 'wuwa', name: 'Wuthering Waves', short: 'WuWa', enabled: false, color: '#7FD6D0' },
	{ id: 'genshin', name: 'Genshin Impact', short: 'GI', enabled: false, color: '#E2C27A' },
	{ id: 'hsr', name: 'Honkai: Star Rail', short: 'HSR', enabled: false, color: '#9C8CF0' },
	{ id: 'endfield', name: 'Arknights: Endfield', short: 'AE', enabled: false, color: '#F2B33D' },
	{ id: 'silverpalace', name: 'Silver Palace', short: 'SP', enabled: false, color: '#C7CCD6' },
];
export const GAME_IDS = GAMES.map((g) => g.id) as string[];
