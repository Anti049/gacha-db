// Alerts for the apps to show as system notifications (12B.3): unread ones (GET, optionally ?since=), and
// marking them read once shown (POST {ids}). A session or a device token both work.
import { error, json } from '@sveltejs/kit';
import { deviceFrom, markAlertsRead, unreadAlerts } from '#lib/server/app-api.ts';
import type { RequestHandler } from './$types';

const profileOf = (locals: App.Locals, request: Request) =>
	locals.user ? locals.profileId : (deviceFrom(request)?.profileId ?? null);

export const GET: RequestHandler = ({ locals, request, url }) => {
	const profileId = profileOf(locals, request);
	if (!profileId) error(401, 'Sign in first');
	return json(unreadAlerts(profileId, url.searchParams.get('since')));
};

export const POST: RequestHandler = async ({ locals, request }) => {
	const profileId = profileOf(locals, request);
	if (!profileId) error(401, 'Sign in first');
	const { ids } = (await request.json().catch(() => ({}))) as { ids?: number[] };
	markAlertsRead(profileId, (ids ?? []).map(Number).filter(Number.isFinite));
	return json({ ok: true });
};
