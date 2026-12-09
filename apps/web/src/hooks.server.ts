// Server hooks: database ready on start, per-game host redirects, sign-in (Phase 8), the active profile
// (owned by the signed-in user) and the admin-only area.

import { getDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { error, redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { and, eq } from 'drizzle-orm';
import { GAME_IDS, gameFromHost, rootUrl } from '#lib/hosts.ts';
import { properUrl } from '#lib/redirects.ts';
import { cookieOptions, SESSION_COOKIE, validateSession } from '#lib/server/auth.ts';
import { dev } from '$app/env';

/**
 * The worker owns migrations. In development (or with MIGRATIONS_DIR set) the web app also migrates, so it
 * can start first; a bundled production build leaves it to the worker.
 */
export const init: ServerInit = () => {
	if (dev || process.env.MIGRATIONS_DIR) migrateDb(getDb());
};

import { isLang, LANG_COOKIE } from '#lib/i18n/index.ts';

export const PROFILE_COOKIE = 'gp_profile';

/**
 * Paths that work without signing in: the login page itself, the iCal feed (it has its own token), uploaded
 * assets, read-only share pages (their random token is the key; Phase 9D.4) and the PWA manifest and worker.
 */
const PUBLIC = [
	/^\/login(\/|$)/,
	/^\/api\/ical\//,
	/^\/assets\/[a-f0-9]{64}$/,
	/^\/s\/[A-Za-z0-9_-]{20,}$/,
	/^\/(manifest\.webmanifest|service-worker\.js)$/,
	// Phase 12B: the apps' handshake (public) and the routes that take a device token instead of a session
	// (each checks the token itself), and phone pairing (the one-time code is the key).
	/^\/api\/app\/(handshake|snapshot|alerts|changes)$/,
	/^\/api\/app\/icons\//,
	/^\/pair$/,
];

export const handle: Handle = async ({ event, resolve }) => {
	// 308 keeps the method and body, so form posts survive the move to the right host.
	const target = properUrl(event.url);
	if (target) return new Response(null, { status: 308, headers: { location: target } });

	const db = getDb();
	const isPublic = PUBLIC.some((re) => re.test(event.url.pathname));
	const session = validateSession(event.cookies.get(SESSION_COOKIE));
	if (session?.renewed)
		event.cookies.set(
			SESSION_COOKIE,
			event.cookies.get(SESSION_COOKIE) ?? '',
			cookieOptions(event.url, session.renewed),
		);
	event.locals.user = session?.user ?? null;

	if (!session && !isPublic) {
		if (event.url.pathname.startsWith('/api/')) error(401, 'Sign in first');
		redirect(303, `${rootUrl('/login')}?next=${encodeURIComponent(event.url.href)}`);
	}

	if (session) {
		// Admin area: the role is checked here and again inside every admin action.
		if (event.url.pathname.startsWith('/admin') && session.user.role !== 'admin') error(403, 'Admins only');
		// The profile cookie only counts when the signed-in user owns that profile.
		const wanted = Number(event.cookies.get(PROFILE_COOKIE));
		const own = (id: number) =>
			db
				.select({ id: t.profiles.id })
				.from(t.profiles)
				.where(and(eq(t.profiles.id, id), eq(t.profiles.ownerUserId, session.user.id)))
				.get();
		const first = db
			.select({ id: t.profiles.id })
			.from(t.profiles)
			.where(eq(t.profiles.ownerUserId, session.user.id))
			.get();
		event.locals.profileId =
			(wanted ? own(wanted)?.id : undefined) ??
			first?.id ??
			db
				.insert(t.profiles)
				.values({ name: session.user.name, settings: {}, ownerUserId: session.user.id })
				.returning({ id: t.profiles.id })
				.get().id;
	} else event.locals.profileId = 0;

	// The theme is chosen on the server too (no flash of the wrong game's colours): the game from the host,
	// else from the first path segment.
	const first = event.url.pathname.split('/')[1] ?? '';
	const game = gameFromHost(event.url.host) ?? (GAME_IDS.includes(first) ? first : '');
	// Interface language (Phase 9D.6): the cookie, else English; also written into <html lang>.
	const lang = event.cookies.get(LANG_COOKIE);
	event.locals.lang = isLang(lang) ? lang : 'en';
	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%gp.game%', game).replace('<html lang="en"', `<html lang="${event.locals.lang}"`),
	});
	// Never framed (12B.3): inside the desktop and mobile apps a page's native access cannot be told apart from
	// a frame inside it on every platform, and no other site has a reason to frame these pages either.
	if (!response.headers.has('content-security-policy'))
		response.headers.set('content-security-policy', "frame-ancestors 'none'");
	response.headers.set('x-frame-options', 'DENY');
	return response;
};
