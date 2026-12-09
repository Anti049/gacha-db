// Universal hooks (server and client navigation): serves zzz.<root>/team from the /zzz/team route.
// The URL in the address bar is left unchanged.
import type { Reroute } from '@sveltejs/kit/hooks';
import { gameFromHost } from '#lib/hosts.ts';

export const reroute: Reroute = ({ url }) => {
	const game = gameFromHost(url.host);
	if (game && !url.pathname.startsWith('/api/')) return `/${game}${url.pathname === '/' ? '' : url.pathname}`;
};
