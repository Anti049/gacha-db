// Game data (mockup Admin-Data.dc.html): the records of one kind on the left, the selected record's editor
// on the right (each field: its synced value and source, fallback or override, the value), banner art and
// icon upload, and bulk paste for a whole version's records.
import { MANUAL_FORMS, parseForm } from '@gp/core';
import { getDb, t } from '@gp/db';
import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import {
	activeEntriesFor,
	audit,
	changedFields,
	clearEntry,
	currentRow,
	EDIT_TABS,
	editTab,
	formStrings,
	importRecords,
	requireAdmin,
	rowValues,
	saveEntry,
	TABLES,
} from '#lib/server/admin.ts';
import { storeUpload, UploadError } from '#lib/server/uploads.ts';
import type { Actions, PageServerLoad } from './$types';

/** The record's label in the list: banners by channel, the rest by name. */
const labelOf = (r: Record<string, unknown>) => String(r.name ?? r.channelName ?? r.id);

export const load: PageServerLoad = ({ params, url, locals }) => {
	requireAdmin(locals.user);
	const tab = editTab(params.kind);
	if (!tab) error(404, 'Not a kind admins can edit');
	const db = getDb();
	const table = TABLES[tab.kind] as unknown as Parameters<ReturnType<typeof getDb>['select']>[0] & {
		game: never;
	};
	const all = (
		db
			.select()
			.from(table as never)
			.where(eq((table as never as { game: never }).game, params.game))
			.all() as Record<string, unknown>[]
	).filter((r) => !('catalogKind' in tab) || r.kind === tab.catalogKind);
	const entries = activeEntriesFor(params.game, tab.kind);
	const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
	const rows = all
		.map((r) => {
			const fs = ((r.provenance as { fieldSources?: Record<string, string> })?.fieldSources ?? {}) as Record<
				string,
				string
			>;
			const manual =
				Object.values(fs).some((s) => s.startsWith('manual-')) ||
				entries.some((e) => e.entityId === String(r.id));
			const synced = Object.values(fs).some((s) => !s.startsWith('manual-'));
			const sub =
				tab.kind === 'banners'
					? `${String(r.version ?? '')} · ${r.startAt ? String(r.startAt).slice(0, 10) : 'start missing'} → ${String(r.endAt ?? '').slice(0, 10)}`
					: String(r.rarity ?? r.role ?? '');
			return {
				id: String(r.id),
				label: labelOf(r),
				sub,
				status: !r.startAt && tab.kind === 'banners' ? 'gap' : manual ? 'manual' : synced ? 'synced' : '',
				sortKey: String(r.startAt ?? r.endAt ?? r.name ?? ''),
			};
		})
		.filter((r) => !q || r.label.toLowerCase().includes(q) || r.id.toLowerCase().includes(q))
		.sort((a, b) =>
			tab.kind === 'banners' || tab.kind === 'events'
				? b.sortKey.localeCompare(a.sortKey)
				: a.label.localeCompare(b.label),
		)
		.slice(0, 200);

	const id = url.searchParams.get('id');
	const creating = url.searchParams.get('new') === '1';
	const row = id
		? currentRow(params.game, tab.kind, id, 'catalogKind' in tab ? tab.catalogKind : undefined)
		: undefined;
	const values = rowValues(tab.kind, row);
	const owners = ((row?.provenance as { fieldSources?: Record<string, string> })?.fieldSources ??
		{}) as Record<string, string>;
	const recordEntries = id ? entries.filter((e) => e.entityId === id) : [];
	// Which fields an active entry sets, and how (the editor shows the mode and the value entered).
	const manualFields: Record<string, { mode: string; value: unknown; entryId: number }> = {};
	for (const e of recordEntries)
		for (const [k, v] of Object.entries(e.fields))
			if (k !== 'id' && k !== 'kind') manualFields[k] = { mode: e.mode, value: v, entryId: e.id };
	return {
		title: 'Game data · Admin',
		tabs: EDIT_TABS.map((x) => ({ slug: x.slug, label: x.label })),
		tab: { slug: tab.slug, label: tab.label, kind: tab.kind },
		rows,
		q,
		version:
			db
				.select()
				.from(t.versions)
				.where(eq(t.versions.game, params.game))
				.all()
				.map((v) => v.version)
				.sort()
				.at(-1) ?? null,
		selected:
			id || creating
				? {
						id: id ?? '',
						creating: creating && !row,
						values,
						owners,
						manualFields,
						note: recordEntries[0]?.note ?? '',
					}
				: null,
		fields: MANUAL_FORMS[tab.kind].filter((f) => !('catalogKind' in tab) || f.name !== 'kind'),
		gap: url.searchParams.get('gap'),
	};
};

export const actions: Actions = {
	/**
	 * Saves the editor. Each field has its own mode (fallback or override); fields of one mode go into one
	 * manual entry, so a record can have both.
	 */
	save: async ({ request, params, locals, url }) => {
		requireAdmin(locals.user);
		const tab = editTab(params.kind);
		if (!tab) error(404, 'Not a kind admins can edit');
		const raw = formStrings(await request.formData());
		const catalogKind = 'catalogKind' in tab ? tab.catalogKind : undefined;
		const parsed: Record<string, unknown> = {
			...parseForm(tab.kind, raw),
			...(catalogKind ? { kind: catalogKind } : {}),
		};
		const id = String(url.searchParams.get('id') ?? parsed.id ?? '').trim();
		if (!id) return fail(400, { errors: ['id: required'] });
		const current = rowValues(tab.kind, currentRow(params.game, tab.kind, id, catalogKind));
		const changed = changedFields(tab.kind, { ...parsed, id }, current);
		const keys = catalogKind ? ['kind', 'id'] : ['id'];
		const fieldsOf = (mode: string) =>
			Object.fromEntries(
				Object.entries(changed).filter(
					([k]) => keys.includes(k) || (raw[`mode.${k}`] ?? 'fallback') === mode,
				),
			);
		const errors: string[] = [];
		let saved = 0;
		for (const mode of ['fallback', 'override'] as const) {
			const f = fieldsOf(mode);
			if (Object.keys(f).every((k) => keys.includes(k))) continue;
			const res = await saveEntry(locals.user, params.game, tab.kind, f, mode, raw.note ?? null);
			if (!res.ok) errors.push(...(res.errors ?? []));
			else saved++;
		}
		if (errors.length) return fail(400, { errors });
		if (!saved) return fail(400, { errors: ['Nothing changed'] });
		redirect(303, `/admin/data/${params.game}/${params.kind}?id=${encodeURIComponent(id)}&saved=1`);
	},
	/** Clears one manual entry (an override hands its fields back to the sources). */
	clear: async ({ request, locals }) => {
		await clearEntry(locals.user, Number((await request.formData()).get('entry')));
		return { cleared: true };
	},
	/** Banner art or an icon: stored as WebP, then put in the field as /assets/<hash>. */
	upload: async ({ request, locals, params, url }) => {
		requireAdmin(locals.user);
		const f = await request.formData();
		const file = f.get('file');
		if (!(file instanceof File) || !file.size) return fail(400, { uploadError: 'Choose an image' });
		try {
			const r = await storeUpload(file, locals.user.id);
			audit(locals.user, 'upload', params.game, 'assets', url.searchParams.get('id'), null, {
				file: file.name.slice(0, 80),
				size: `${r.width}×${r.height}`,
			});
			return {
				uploaded: {
					path: `/assets/${r.hash}`,
					name: file.name,
					width: r.width,
					height: r.height,
					size: file.size,
				},
			};
		} catch (e) {
			if (e instanceof UploadError) return fail(400, { uploadError: e.message });
			throw e;
		}
	},
	/** Bulk paste: CSV or JSON, checked first; `confirm` saves the valid rows after a preview. */
	bulk: async ({ request, locals, params }) => {
		requireAdmin(locals.user);
		const tab = editTab(params.kind);
		if (!tab) error(404, 'Not a kind admins can edit');
		const f = await request.formData();
		const text = String(f.get('text') ?? '');
		if (!text.trim()) return fail(400, { bulk: { rows: [], saved: 0, parseError: 'Paste some rows first' } });
		const confirm = f.get('confirm') === '1';
		const extra = 'catalogKind' in tab ? { kind: tab.catalogKind } : {};
		const res = await importRecords(
			locals.user,
			params.game,
			tab.kind,
			text,
			f.get('mode') === 'override' ? 'override' : 'fallback',
			!confirm,
			extra,
			true,
		);
		return { bulk: res, text };
	},
};
