// "Sync now" buttons: POST /api/sync/<job> asks the worker to run that job.

import { error, json } from '@sveltejs/kit';
import { runJob } from '#lib/server/worker.ts';
import type { RequestHandler } from './$types';

/** Jobs the UI may start; maintenance jobs (backup, prune) stay scheduled-only. */
const ALLOWED = new Set([
	'news',
	'codes',
	'meta',
	'static',
	'catalog',
	'notes',
	'roster',
	'endgame',
	'checkin',
	'engine',
]);

export const POST: RequestHandler = async ({ params }) => {
	if (!ALLOWED.has(params.job)) error(404, 'Unknown job');
	return json(await runJob(params.job));
};
