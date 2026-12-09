// The admin area. The hooks already turn non-admins away; this check keeps the area closed even if that
// path rule changes.
import { requireAdmin } from '#lib/server/admin.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	requireAdmin(locals.user);
	return { user: locals.user };
};
