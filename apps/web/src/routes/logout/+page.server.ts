// Sign out: ends the session on the server and clears the cookie.
import { redirect } from '@sveltejs/kit';
import { cookieOptions, endSession, SESSION_COOKIE } from '#lib/server/auth.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: ({ cookies, url }) => {
		endSession(cookies.get(SESSION_COOKIE));
		cookies.delete(SESSION_COOKIE, cookieOptions(url, new Date(0)));
		redirect(303, '/login');
	},
};
