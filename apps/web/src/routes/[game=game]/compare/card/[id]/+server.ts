// The build card as a PNG (download or share). Rendered on demand for the signed-in profile's own roster.
import { error } from '@sveltejs/kit';
import { renderCard } from '#lib/server/card-png.ts';
import { buildCard } from '#lib/server/compare.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, url }) => {
	const card = buildCard(locals.profileId, params.game, params.id);
	if (!card) error(404, 'Unknown agent');
	const png = await renderCard(card);
	const file = `${card.name.replace(/[^\p{L}\d]+/gu, '-')}-build.png`;
	// A fresh ArrayBuffer copy: Response wants plain bytes, not a view over a shared buffer.
	return new Response(new Uint8Array(png).buffer, {
		headers: {
			'content-type': 'image/png',
			'cache-control': 'private, max-age=300',
			// ?download=1 saves the file; without it the browser shows it (for "copy link" and previews).
			...(url.searchParams.has('download')
				? { 'content-disposition': `attachment; filename="${file}"` }
				: {}),
		},
	});
};
