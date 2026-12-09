// App-wide data: the signed-in user's own profiles (for the picker), the active one, and the user.
import { getDb, t } from '@gp/db';
import { eq } from 'drizzle-orm';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	// Only profiles this user owns are listed; signed out (the login page) there are none.
	profiles: locals.user
		? getDb()
				.select({ id: t.profiles.id, name: t.profiles.name })
				.from(t.profiles)
				.where(eq(t.profiles.ownerUserId, locals.user.id))
				.all()
		: [],
	profileId: locals.profileId,
	user: locals.user,
	lang: locals.lang,
});
