// Edit one record: set fields by hand (fallback or override), see which source set each field, and clear
// manual entries so the sources take over again.
import { MANUAL_FORMS, parseForm } from '@gp/core';
import { error, fail } from '@sveltejs/kit';
import {
	activeEntriesFor,
	changedFields,
	clearEntry,
	currentRow,
	formStrings,
	isManualKind,
	rowValues,
	saveEntry,
} from '#lib/server/admin.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	if (!isManualKind(params.kind)) error(404, 'Not a kind admins can edit');
	const ck = url.searchParams.get('ck') ?? undefined;
	const row = currentRow(params.game, params.kind, params.id, ck);
	const entries = activeEntriesFor(params.game, params.kind, params.id);
	if (!row && !entries.length) error(404, 'No such record');
	const values = rowValues(params.kind, row);
	return {
		title: `${String(values.name ?? values.channelName ?? params.id)} · Admin`,
		fields: MANUAL_FORMS[params.kind],
		values,
		owners: ((row?.provenance as { fieldSources?: Record<string, string> })?.fieldSources ?? {}) as Record<
			string,
			string
		>,
		entries,
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals, url }) => {
		if (!isManualKind(params.kind)) error(404, 'Not a kind admins can edit');
		const raw = formStrings(await request.formData());
		const current = rowValues(
			params.kind,
			currentRow(params.game, params.kind, params.id, url.searchParams.get('ck') ?? undefined),
		);
		// The id cannot change here (it is the record's key), so the URL's id always wins.
		const fields = changedFields(params.kind, { ...parseForm(params.kind, raw), id: params.id }, current);
		if (!Object.keys(fields).length) return fail(400, { errors: ['Nothing changed'] });
		const mode = raw.mode === 'override' ? 'override' : 'fallback';
		const res = await saveEntry(locals.user, params.game, params.kind, fields, mode, raw.note ?? null);
		if (!res.ok) return fail(400, { errors: res.errors ?? [] });
		return { saved: true };
	},
	clear: async ({ request, locals }) => {
		await clearEntry(locals.user, Number((await request.formData()).get('entry')));
		return { cleared: true };
	},
};
