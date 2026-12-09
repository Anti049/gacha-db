// A failure screenshot from gacha-dailies, proxied for admins only (screenshots can show the UID). Names
// are checked by the client before any request is made.
import { DailiesClient, DailiesError } from '@gp/server';
import { error } from '@sveltejs/kit';
import { requireAdmin } from '#lib/server/admin.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	requireAdmin(locals.user);
	try {
		const png = await new DailiesClient().screenshot(params.run, params.name);
		return new Response(png as Uint8Array<ArrayBuffer>, {
			headers: {
				'content-type': 'image/png',
				'cache-control': 'private, max-age=3600',
				'x-content-type-options': 'nosniff',
			},
		});
	} catch (e) {
		error(
			e instanceof DailiesError ? e.status : 502,
			e instanceof Error ? e.message : 'Could not load the screenshot',
		);
	}
};
