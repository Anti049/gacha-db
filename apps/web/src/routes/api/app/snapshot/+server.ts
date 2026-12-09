// The local copy for one game (12B.3), for a device token. ETag on the content: If-None-Match gets a 304,
// so the apps' minute-by-minute check costs almost nothing when nothing changed. Gzipped when asked.
import type { GameId } from '@gp/core';
import { error } from '@sveltejs/kit';
import { GAMES } from '#lib/hosts.ts';
import { deviceFrom, snapshotFor } from '#lib/server/app-api.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, url }) => {
	const device = deviceFrom(request);
	if (!device) error(401, 'Unknown device: pair or sign in again');
	const game = (url.searchParams.get('game') ?? 'zzz') as GameId;
	if (!GAMES.some((g) => g.id === game && g.enabled)) error(404, 'No such game');
	const snap = await snapshotFor(device.profileId, game);
	const etag = `"${snap.etag}"`;
	const headers: Record<string, string> = { etag, 'cache-control': 'private, no-cache' };
	if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
	const body = JSON.stringify(snap);
	if (/\bgzip\b/.test(request.headers.get('accept-encoding') ?? ''))
		return new Response(Bun.gzipSync(body), {
			headers: { ...headers, 'content-type': 'application/json', 'content-encoding': 'gzip' },
		});
	return new Response(body, { headers: { ...headers, 'content-type': 'application/json' } });
};
