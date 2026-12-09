// App-wide data: every profile (for the picker) and the active one.
import { getDb, t } from '@gp/db';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	profiles: getDb().select({ id: t.profiles.id, name: t.profiles.name }).from(t.profiles).all(),
	profileId: locals.profileId,
});
