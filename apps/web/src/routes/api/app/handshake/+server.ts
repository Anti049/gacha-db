// The apps' first call (12B.1): is this a Gacha Planner server, which version, and can this app read its copy.
// Public and cheap; the app gives up after four seconds and opens its offline copy instead.
import { SNAPSHOT_SCHEMA } from '@gp/core';
import { json } from '@sveltejs/kit';
import { MIN_APP_VERSION, SERVER_VERSION } from '#lib/server/app-api.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	json(
		{
			app: 'gacha-planner',
			serverVersion: SERVER_VERSION,
			serverTime: new Date().toISOString(),
			snapshotSchema: SNAPSHOT_SCHEMA,
			minAppVersion: MIN_APP_VERSION,
			// Phones do not update themselves: the apps compare this with their own version and say so.
			latestAppVersion: process.env.GP_LATEST_APP_VERSION || SERVER_VERSION,
		},
		{ headers: { 'cache-control': 'no-store' } },
	);
