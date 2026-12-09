// GET /api/backup → the active profile's backup as a JSON download (Settings → Export backup).
import { exportProfile } from '#lib/server/backup.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const body = JSON.stringify(exportProfile(locals.profileId), null, 2);
	return new Response(body, {
		headers: {
			'content-type': 'application/json',
			'content-disposition': `attachment; filename="gacha-planner-backup-${new Date().toISOString().slice(0, 10)}.json"`,
			'cache-control': 'no-store',
		},
	});
};
