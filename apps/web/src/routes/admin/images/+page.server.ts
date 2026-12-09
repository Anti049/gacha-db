// Image uploads for icons and portraits the sources do not have yet.
import { getDb, t } from '@gp/db';
import { fail } from '@sveltejs/kit';
import { desc } from 'drizzle-orm';
import { requireAdmin } from '#lib/server/admin.ts';
import { storeUpload, UploadError } from '#lib/server/uploads.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	title: 'Images · Admin',
	assets: getDb().select().from(t.assets).orderBy(desc(t.assets.uploadedAt)).limit(200).all(),
});

export const actions: Actions = {
	default: async ({ request, locals }) => {
		requireAdmin(locals.user);
		const file = (await request.formData()).get('file');
		if (!(file instanceof File) || !file.size) return fail(400, { error: 'Choose an image' });
		try {
			const { hash } = await storeUpload(file, locals.user.id);
			return { path: `/assets/${hash}` };
		} catch (e) {
			if (e instanceof UploadError) return fail(400, { error: e.message });
			throw e;
		}
	},
};
