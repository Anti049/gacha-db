// One icon of the local copy as a 160 px WebP, for a device token (12B.3). The app asks only for icons whose
// hash changed since its last download.
import { error } from '@sveltejs/kit';
import { deviceFrom, iconWebp } from '#lib/server/app-api.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, params, url }) => {
	if (!deviceFrom(request)) error(401, 'Unknown device');
	const id = params.file.replace(/\.webp$/, '');
	const bytes = await iconWebp(url.searchParams.get('game') ?? 'zzz', params.kind, id);
	if (!bytes) error(404, 'No cached icon');
	return new Response(bytes as Uint8Array<ArrayBuffer>, {
		headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=86400' },
	});
};
