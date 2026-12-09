// Registers the app the signed-in user is running (12B.6 copy.ts): returns a device token, shown only here.
import { error, json } from '@sveltejs/kit';
import { registerDevice } from '#lib/server/app-api.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) error(401, 'Sign in first');
	const body = (await request.json().catch(() => ({}))) as { name?: string; platform?: string };
	return json(
		registerDevice(locals.user.id, locals.profileId, String(body.name ?? ''), String(body.platform ?? '')),
	);
};
