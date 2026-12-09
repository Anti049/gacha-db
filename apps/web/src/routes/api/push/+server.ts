// Saves (POST) or removes (DELETE) this browser's push subscription for the active profile.
import { getDb, t } from '@gp/db';
import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const sub = (await request.json()) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
	if (!sub.endpoint?.startsWith('https://') || !sub.keys?.p256dh || !sub.keys.auth)
		error(400, 'Not a push subscription');
	const keys = { p256dh: sub.keys.p256dh, auth: sub.keys.auth };
	getDb()
		.insert(t.pushSubscriptions)
		.values({ profileId: locals.profileId, endpoint: sub.endpoint, keys })
		.onConflictDoUpdate({ target: t.pushSubscriptions.endpoint, set: { profileId: locals.profileId, keys } })
		.run();
	return json({ ok: true });
};

export const DELETE: RequestHandler = async ({ request }) => {
	const { endpoint } = (await request.json()) as { endpoint?: string };
	if (endpoint) getDb().delete(t.pushSubscriptions).where(eq(t.pushSubscriptions.endpoint, endpoint)).run();
	return json({ ok: true });
};
