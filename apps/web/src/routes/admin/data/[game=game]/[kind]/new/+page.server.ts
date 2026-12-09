// Add a record by hand (e.g. an agent announced before any data source lists it).
import { MANUAL_FORMS, parseForm } from '@gp/core';
import { error, fail, redirect } from '@sveltejs/kit';
import { formStrings, isManualKind, saveEntry } from '#lib/server/admin.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	if (!isManualKind(params.kind)) error(404, 'Not a kind admins can edit');
	return { title: `New ${params.kind} · Admin`, fields: MANUAL_FORMS[params.kind] };
};

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		if (!isManualKind(params.kind)) error(404, 'Not a kind admins can edit');
		const raw = formStrings(await request.formData());
		const fields = parseForm(params.kind, raw);
		const mode = raw.mode === 'override' ? 'override' : 'fallback';
		const res = await saveEntry(locals.user, params.game, params.kind, fields, mode, raw.note ?? null);
		if (!res.ok) return fail(400, { errors: res.errors ?? [] });
		const ck = params.kind === 'catalog' ? `?ck=${fields.kind}` : '';
		redirect(303, `/admin/data/${params.game}/${params.kind}/${encodeURIComponent(String(fields.id))}${ck}`);
	},
};
