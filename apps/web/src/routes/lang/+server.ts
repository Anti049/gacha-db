// Switch the interface language: sets the cookie (for the whole site, all game subdomains) and goes back.
import { redirect } from '@sveltejs/kit';
import { isLang, LANG_COOKIE } from '#lib/i18n/index.ts';
import { cookieOptions } from '#lib/server/auth.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url, cookies }) => {
	const to = url.searchParams.get('to');
	const next = url.searchParams.get('next') ?? '/';
	if (isLang(to))
		cookies.set(LANG_COOKIE, to, {
			...cookieOptions(url, new Date(Date.now() + 365 * 86_400_000)),
			httpOnly: false,
		});
	// Only same-site paths: never an open redirect.
	redirect(303, next.startsWith('/') && !next.startsWith('//') ? next : '/');
};
