// One kind's records for admins: every row with where its values came from, filterable by name or id.
import { getDb } from '@gp/db';
import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { activeEntriesFor, isManualKind, MANUAL_KINDS, TABLES } from '#lib/server/admin.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	if (!isManualKind(params.kind)) error(404, 'Not a kind admins can edit');
	const table = TABLES[params.kind] as never as Parameters<ReturnType<typeof getDb>['select']>[0] & {
		game: never;
	};
	const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
	const rows = (
		getDb()
			.select()
			.from(table as never)
			.where(eq((table as never as { game: never }).game, params.game))
			.all() as Record<string, unknown>[]
	)
		.map((r) => {
			const fs = ((r.provenance as { fieldSources?: Record<string, string> })?.fieldSources ?? {}) as Record<
				string,
				string
			>;
			const sources = [...new Set(Object.values(fs))];
			return {
				id: String(r.id),
				catalogKind: params.kind === 'catalog' ? String(r.kind) : null,
				label: String(r.name ?? r.channelName ?? r.id),
				extra: String(r.version ?? r.rarity ?? r.kind ?? ''),
				sources: sources.length ? sources : [String((r.provenance as { source?: string })?.source ?? '?')],
				manual: sources.some((s) => s.startsWith('manual-')),
			};
		})
		.filter((r) => !q || r.label.toLowerCase().includes(q) || r.id.toLowerCase().includes(q))
		.sort((a, b) => a.label.localeCompare(b.label));
	return {
		title: `${params.kind} · Admin`,
		kinds: MANUAL_KINDS,
		rows,
		q,
		entries: activeEntriesFor(params.game, params.kind).length,
	};
};
