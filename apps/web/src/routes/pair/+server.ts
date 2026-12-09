// Phone pairing (12B.9): the QR code from Settings → Devices opens this URL in the app. A valid, unused,
// unexpired code signs the phone in as that user and profile and goes home, where the app registers itself.
import { error, redirect } from '@sveltejs/kit';
import { usePairingCode } from '#lib/server/app-api.ts';
import { cookieOptions, createSession, SESSION_COOKIE } from '#lib/server/auth.ts';
import type { RequestHandler } from './$types';

/** The active-profile cookie (the same name hooks.server.ts reads). */
const PROFILE_COOKIE = 'gp_profile';

export const GET: RequestHandler = ({ url, cookies }) => {
	const code = url.searchParams.get('code') ?? '';
	const who = code ? usePairingCode(code) : null;
	if (!who)
		error(400, 'This pairing code was already used or has expired. Make a new one in Settings → Devices.');
	const s = createSession(who.userId);
	cookies.set(SESSION_COOKIE, s.token, cookieOptions(url, s.expires));
	cookies.set(PROFILE_COOKIE, String(who.profileId), cookieOptions(url, s.expires));
	redirect(303, '/');
};
