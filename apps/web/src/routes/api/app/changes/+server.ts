// Offline edits from the apps (12C.3): POST { deviceNow, changes: OfflineChange[] } with a device token.
// Answers { answers: ChangeAnswer[] }, one per change in order. Retrying a batch is safe: each change id is
// applied once and later gets its first answer again.
import type { OfflineChange } from '@gp/core';
import { error, json } from '@sveltejs/kit';
import { GAMES } from '#lib/hosts.ts';
import { deviceFrom } from '#lib/server/app-api.ts';
import { applyChanges, MAX_BATCH } from '#lib/server/changes.ts';
import { runJob } from '#lib/server/worker.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const device = deviceFrom(request);
	if (!device) error(401, 'Unknown device: pair or sign in again');
	const body = (await request.json().catch(() => null)) as {
		deviceNow?: string;
		changes?: OfflineChange[];
	} | null;
	if (!body || !Array.isArray(body.changes)) error(400, 'Expected { deviceNow, changes }');
	if (body.changes.length > MAX_BATCH) error(413, `At most ${MAX_BATCH} changes per request`);
	// The device's clock may be off: its times are moved by the difference it shows right now.
	const deviceNow = Date.parse(body.deviceNow ?? '');
	const skewMs = Number.isNaN(deviceNow) ? 0 : Date.now() - deviceNow;
	const { answers, wishlistChanged } = applyChanges(device, body.changes, skewMs, {
		games: GAMES.filter((g) => g.enabled).map((g) => g.id),
	});
	// Same follow-up as a wishlist change on the web: the engine recomputes plans and projected teams.
	if (wishlistChanged) runJob('engine').catch(() => {});
	return json({ answers });
};
