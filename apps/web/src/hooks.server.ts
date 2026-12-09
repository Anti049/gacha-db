// Server hooks: database ready on start, the active profile from its cookie, and per-game host redirects.
import { getDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { seed } from '@gp/db/seed';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { eq } from 'drizzle-orm';
import { GAME_IDS, gameFromHost } from '#lib/hosts.ts';
import { properUrl } from '#lib/redirects.ts';
import { dev } from '$app/env';

/**
 * The worker owns migrations. In development (or with MIGRATIONS_DIR set) the web app also migrates, so it
 * can start first; a bundled production build leaves it to the worker.
 */
export const init: ServerInit = () => {
	if (dev || process.env.MIGRATIONS_DIR) migrateDb(getDb());
};

export const PROFILE_COOKIE = 'gp_profile';

export const handle: Handle = async ({ event, resolve }) => {
	// 308 keeps the method and body, so form posts survive the move to the right host.
	const target = properUrl(event.url);
	if (target) return new Response(null, { status: 308, headers: { location: target } });

	// Active profile: the cookie if it names a real profile, else the first one (created if none). Phase 8
	// puts sign-in in front of this.
	const db = getDb();
	const wanted = Number(event.cookies.get(PROFILE_COOKIE));
	const found = wanted
		? db.select({ id: t.profiles.id }).from(t.profiles).where(eq(t.profiles.id, wanted)).get()
		: undefined;
	event.locals.profileId = found?.id ?? seed(db, 'Me');
	// The theme is chosen on the server too (no flash of the wrong game's colours): the game from the host,
	// else from the first path segment.
	const game =
		gameFromHost(event.url.host) ??
		(GAME_IDS.includes(event.url.pathname.split('/')[1] ?? '') ? event.url.pathname.split('/')[1] : '');
	return resolve(event, { transformPageChunk: ({ html }) => html.replace('%gp.game%', game ?? '') });
};
