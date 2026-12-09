// Uploaded images (Phase 8.9). Content-addressed, so they never change: cached for a year. Public, like
// the game's own icons, so pages on every host and the service worker can load them.
import { error } from '@sveltejs/kit';
import { readUpload } from '#lib/server/uploads.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	const bytes = await readUpload(params.hash);
	if (!bytes) error(404, 'No such image');
	return new Response(bytes as Uint8Array<ArrayBuffer>, {
		headers: {
			'content-type': 'image/webp',
			'cache-control': 'public, max-age=31536000, immutable',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'",
		},
	});
};
