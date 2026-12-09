// Bulk import of manual entries: paste or upload CSV/JSON, check it with a dry run, then save.
import { error, fail } from '@sveltejs/kit';
import { importRecords, isManualKind, MANUAL_KINDS } from '#lib/server/admin.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ title: 'Import · Admin', kinds: MANUAL_KINDS });

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const f = await request.formData();
		const kind = String(f.get('kind'));
		if (!isManualKind(kind)) error(400, 'Unknown kind');
		const file = f.get('file');
		const text =
			file instanceof File && file.size
				? file.size > 5_000_000
					? ''
					: await file.text()
				: String(f.get('text') ?? '');
		if (!text.trim())
			return fail(400, {
				parseError: 'Paste rows or choose a file (at most 5 MB)',
				rows: [],
				saved: 0,
				dryRun: true,
			});
		const dryRun = f.get('dryRun') === 'on';
		const res = await importRecords(
			locals.user,
			String(f.get('game') ?? 'zzz'),
			kind,
			text,
			f.get('mode') === 'override' ? 'override' : 'fallback',
			dryRun,
		);
		return { ...res, dryRun };
	},
};
