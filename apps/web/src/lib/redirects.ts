// Where a request belongs when subdomains are on (Phase 6.12). Pure, so the three rules are unit-tested.

import type { GameId } from '@gp/core';
import { GAME_IDS, gameFromHost, gameUrl, rootDomain, rootUrl } from './hosts-core.ts';

/** Shared pages live on the bare root. */
// Root-host pages (share links included: one URL per link, whichever game host made it).
export const SHARED = ['/accounts', '/settings', '/admin', '/login', '/logout', '/s'];

/** The URL to redirect to, or null when the request is already on the right host. */
export function properUrl(url: URL): string | null {
	if (!rootDomain() || url.pathname.startsWith('/api/')) return null;
	const host = gameFromHost(url.host);
	const first = url.pathname.split('/')[1] ?? '';
	const rest = (p: string) => `/${p.split('/').slice(2).join('/')}`.replace(/\/$/, '') || '/';
	const qs = url.search;
	if (host) {
		// 1. A game host asked for another game's path → that game's host.
		if (GAME_IDS.includes(first)) return gameUrl(first as GameId, rest(url.pathname)) + qs;
		// 2. A game host asked for a shared page → the root.
		if (SHARED.some((s) => url.pathname === s || url.pathname.startsWith(`${s}/`)))
			return rootUrl(url.pathname) + qs;
		return null;
	}
	// 3. The bare root asked for a game path → the game's host.
	if (GAME_IDS.includes(first)) return gameUrl(first as GameId, rest(url.pathname)) + qs;
	return null;
}
