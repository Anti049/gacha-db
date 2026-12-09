// Universal hooks (server and client navigation): serves zzz.<root>/team from the /zzz/team route.
// The URL in the address bar is left unchanged.
import type { Reroute } from '@sveltejs/kit/hooks';
import { gameFromHost } from '#lib/hosts.ts';

export const reroute: Reroute = ({ url }) => {
	const game = gameFromHost(url.host);
	// API routes and uploaded images are shared by every host, so they are not rerouted.
	if (game && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/assets/'))
		return `/${game}${url.pathname === '/' ? '' : url.pathname}`;
};
