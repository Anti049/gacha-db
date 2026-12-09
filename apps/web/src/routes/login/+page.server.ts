// Sign-in. On first run (no users yet) the same page creates the first account as admin, and gives it
// every profile made before sign-in existed.
import { getDb, t } from '@gp/db';
import { fail, redirect } from '@sveltejs/kit';
import { isNull } from 'drizzle-orm';
import {
	checkPassword,
	cookieOptions,
	createSession,
	createUser,
	loginBlocked,
	loginFailed,
	loginSucceeded,
	SESSION_COOKIE,
	safeNext,
} from '#lib/server/auth.ts';
import type { Actions, PageServerLoad } from './$types';

const firstRun = () => !getDb().select({ id: t.users.id }).from(t.users).get();

export const load: PageServerLoad = ({ url, locals }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next')));
	return { firstRun: firstRun(), next: url.searchParams.get('next') ?? '' };
};

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const password = String(f.get('password') ?? '');
		const next = safeNext(String(f.get('next') ?? ''));
		let userId: number;
		if (firstRun()) {
			if (!name) return fail(400, { error: 'Pick a name' });
			try {
				userId = await createUser(name, password, 'admin');
			} catch (e) {
				return fail(400, { error: e instanceof Error ? e.message : String(e) });
			}
			// Profiles from before sign-in existed now belong to the first admin.
			getDb().update(t.profiles).set({ ownerUserId: userId }).where(isNull(t.profiles.ownerUserId)).run();
		} else {
			const ip = getClientAddress();
			if (loginBlocked(ip)) return fail(429, { error: 'Too many failed attempts. Try again in 15 minutes.' });
			const user = await checkPassword(name, password);
			if (!user) {
				loginFailed(ip);
				return fail(400, { error: 'Wrong name or password' });
			}
			loginSucceeded(ip);
			userId = user.id;
		}
		const { token, expires } = createSession(userId);
		cookies.set(SESSION_COOKIE, token, cookieOptions(url, expires));
		redirect(303, next);
	},
};
