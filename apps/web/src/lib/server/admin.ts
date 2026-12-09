// Admin data entry (Phase 8.8–8.9): manual entries, the audit log, bulk import and image uploads. Every
// function here re-checks the admin role itself, so a route that forgets to is still safe.
import { join } from 'node:path';
import { MANUAL_SCHEMAS, type ManualKind, parseForm, validateManual } from '@gp/core';
import { dataDir, getDb, t } from '@gp/db';
import { error } from '@sveltejs/kit';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

/** The worker client, loaded when a job is run (it reads $app/env, which exists only inside the app). */
const runJob = async (...args: Parameters<typeof import('./worker.ts').runJob>) =>
	(await import('./worker.ts')).runJob(...args);

type User = App.Locals['user'];
export const MANUAL_KINDS = Object.keys(MANUAL_SCHEMAS) as ManualKind[];
export const isManualKind = (k: string): k is ManualKind => (MANUAL_KINDS as string[]).includes(k);

/** The table each manual kind lands in (the same tables the sources write). */
export const TABLES: Record<ManualKind, SQLiteTable & { game: never; id: never }> = {
	characters: t.characters,
	weapons: t.weapons,
	banners: t.banners,
	events: t.events,
	catalog: t.catalog,
} as never;

export function requireAdmin(user: User): asserts user is NonNullable<User> & { role: 'admin' } {
	if (user?.role !== 'admin') error(403, 'Admins only');
}

export function audit(
	user: User,
	action: string,
	game: string | null,
	kind: string | null,
	entityId: string | null,
	before: unknown,
	after: unknown,
) {
	getDb()
		.insert(t.auditLog)
		.values({
			userId: user?.id ?? null,
			action,
			game,
			kind,
			entityId,
			before: before ?? null,
			after: after ?? null,
			at: new Date().toISOString(),
		})
		.run();
}

/**
 * The current row for an entity, as stored (with its provenance), or undefined. Catalog rows are keyed by
 * item kind and id, so pass the catalog kind when there is one.
 */
export function currentRow(
	game: string,
	kind: ManualKind,
	entityId: string,
	catalogKind?: unknown,
): Record<string, unknown> | undefined {
	const table = TABLES[kind] as unknown as Record<string, never> & SQLiteTable;
	const extra =
		kind === 'catalog' && typeof catalogKind === 'string' ? [eq(t.catalog.kind, catalogKind)] : [];
	return getDb()
		.select()
		.from(table)
		.where(and(eq(table.game, game), eq(table.id, entityId), ...extra))
		.get() as Record<string, unknown> | undefined;
}

export interface SaveResult {
	ok: boolean;
	errors?: string[];
	entryId?: number;
}

/**
 * Checks one manual entry without saving it: the zod schema (whole record when new, given fields when the
 * record exists), then the cross-checks that need the database.
 */
export function checkEntry(
	game: string,
	kind: ManualKind,
	fields: Record<string, unknown>,
): { errors: string[]; entityId: string; exists: boolean } {
	const entityId = String(fields.id ?? '').trim();
	if (!entityId) return { errors: ['id: required'], entityId, exists: false };
	if (kind === 'catalog' && !fields.kind)
		return { errors: ['kind: required (catalog items are keyed by kind and id)'], entityId, exists: false };
	const existing = currentRow(game, kind, entityId, fields.kind);
	const res = validateManual(kind, fields, Boolean(existing));
	const errors = res.success
		? []
		: res.error.issues.map((i) => `${i.path.join('.') || 'record'}: ${i.message}`);
	// A banner's featured agents must be known, or the planner cannot show them; add the agent first.
	if (kind === 'banners') {
		const ids = [...((fields.featuredIds as string[]) ?? []), ...((fields.featuredA as string[]) ?? [])];
		const table = fields.kind === 'weapon' ? t.weapons : t.characters;
		for (const id of ids) {
			if (
				!getDb()
					.select({ id: table.id })
					.from(table)
					.where(and(eq(table.game, game), eq(table.id, id)))
					.get()
			)
				errors.push(
					`featured: no ${fields.kind === 'weapon' ? 'W-Engine' : 'agent'} with id "${id}" (add it first)`,
				);
		}
	}
	return { errors, entityId, exists: Boolean(existing) };
}

/** Saves a manual entry, writes the audit row, and asks the worker to merge it. */
export async function saveEntry(
	user: User,
	game: string,
	kind: ManualKind,
	fields: Record<string, unknown>,
	mode: 'override' | 'fallback',
	note: string | null,
): Promise<SaveResult> {
	requireAdmin(user);
	const { errors, entityId } = checkEntry(game, kind, fields);
	if (errors.length) return { ok: false, errors };
	const now = new Date().toISOString();
	const entry = getDb()
		.insert(t.manualEntries)
		.values({ game, kind, entityId, fields, mode, note: note || null, createdBy: user.id, createdAt: now })
		.returning({ id: t.manualEntries.id })
		.get();
	audit(
		user,
		`manual.${mode}`,
		game,
		kind,
		entityId,
		currentRow(game, kind, entityId, fields.kind) ?? null,
		fields,
	);
	await runJob('merge-manual', true, { game, kind });
	return { ok: true, entryId: entry.id };
}

/**
 * Removes a manual entry. A cleared override hands its fields back to the sources (the worker re-syncs the
 * kind); a cleared fallback simply stops filling.
 */
export async function clearEntry(user: User, id: number) {
	requireAdmin(user);
	const db = getDb();
	const e = db
		.select()
		.from(t.manualEntries)
		.where(and(eq(t.manualEntries.id, id), isNull(t.manualEntries.retiredAt)))
		.get();
	if (!e) return;
	db.update(t.manualEntries)
		.set({ retiredAt: new Date().toISOString() })
		.where(eq(t.manualEntries.id, id))
		.run();
	audit(user, 'manual.cleared', e.game, e.kind, e.entityId, e.fields, null);
	await runJob('merge-manual', true, {
		game: e.game,
		kind: e.kind,
		...(e.mode === 'override' ? { release: e.entityId, fields: Object.keys(e.fields).join(',') } : {}),
	});
}

export function activeEntriesFor(game: string, kind: string, entityId?: string) {
	return getDb()
		.select()
		.from(t.manualEntries)
		.where(
			and(
				eq(t.manualEntries.game, game),
				eq(t.manualEntries.kind, kind),
				isNull(t.manualEntries.retiredAt),
				...(entityId ? [eq(t.manualEntries.entityId, entityId)] : []),
			),
		)
		.orderBy(desc(t.manualEntries.createdAt))
		.all();
}

export const uploadsDir = () => join(dataDir(), 'uploads');

/** A stored row as the form's fields (events keep Polychromes in two columns). */
export function rowValues(
	kind: ManualKind,
	row: Record<string, unknown> | undefined,
): Record<string, unknown> {
	if (!row) return {};
	if (kind === 'events' && row.currencyAmount != null)
		return { ...row, premiumCurrency: { amount: row.currencyAmount, confidence: row.currencyConfidence } };
	return row;
}

/** The submitted fields that differ from the stored record, plus the key fields (always needed). */
export function changedFields(
	kind: ManualKind,
	submitted: Record<string, unknown>,
	current: Record<string, unknown>,
): Record<string, unknown> {
	const keys = kind === 'catalog' ? ['kind', 'id'] : ['id'];
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(submitted)) {
		if (keys.includes(k) || JSON.stringify(v) !== JSON.stringify(current[k])) out[k] = v;
	}
	return Object.keys(out).some((k) => !keys.includes(k)) ? out : {};
}

/** Form data as plain strings (files are ignored). */
export const formStrings = (f: FormData) =>
	Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === 'string')) as Record<string, string>;

/** A small CSV reader (quoted fields, doubled quotes, CRLF): the first row is the header. */
export function parseCsv(text: string): Record<string, string>[] {
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === '"' && text[i + 1] === '"') {
				cell += '"';
				i++;
			} else if (c === '"') quoted = false;
			else cell += c;
		} else if (c === '"') quoted = true;
		else if (c === ',') {
			row.push(cell);
			cell = '';
		} else if (c === '\n' || c === '\r') {
			if (c === '\r' && text[i + 1] === '\n') i++;
			row.push(cell);
			if (row.some((v) => v.trim())) rows.push(row);
			row = [];
			cell = '';
		} else cell += c;
	}
	row.push(cell);
	if (row.some((v) => v.trim())) rows.push(row);
	const [head, ...body] = rows;
	if (!head) return [];
	const keys = head.map((h) => h.trim());
	return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
}

export interface ImportRow {
	line: number;
	entityId: string;
	action: 'add' | 'edit';
	errors: string[];
}

/**
 * Bulk import (Phase 8.8): JSON (an array of records) or CSV (a header row, lists comma-separated inside
 * quotes). Every row is checked first; nothing is saved when any row has an error, or on a dry run. Saved
 * rows become manual entries and the kind is merged once at the end.
 */
export async function importRecords(
	user: User,
	game: string,
	kind: ManualKind,
	text: string,
	mode: 'override' | 'fallback',
	dryRun: boolean,
	/** Fields every row gets (e.g. the catalog kind on the Bangboo tab). */
	extra: Record<string, unknown> = {},
	/** Save the rows that pass and skip the rest (the Game data page's "Save N valid rows"). */
	validOnly = false,
): Promise<{ rows: ImportRow[]; saved: number; parseError?: string }> {
	requireAdmin(user);
	let records: Record<string, unknown>[];
	const trimmed = text.trim();
	try {
		if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
			const parsed = JSON.parse(trimmed);
			records = Array.isArray(parsed) ? parsed : [parsed];
		} else records = parseCsv(trimmed).map((r) => parseForm(kind, r));
		records = records.map((r) => ({ ...r, ...extra }));
	} catch (e) {
		return { rows: [], saved: 0, parseError: e instanceof Error ? e.message : String(e) };
	}
	if (records.length > 2000) return { rows: [], saved: 0, parseError: 'At most 2000 rows per import' };
	const rows = records.map((fields, i) => {
		const { errors, entityId, exists } = checkEntry(game, kind, fields);
		return { line: i + 1, entityId, action: exists ? ('edit' as const) : ('add' as const), errors };
	});
	if (dryRun || (!validOnly && rows.some((r) => r.errors.length))) return { rows, saved: 0 };
	// Only rows without errors are written (all of them, unless validOnly let invalid ones through).
	const keep = records.map((_, i) => !rows[i]?.errors.length);
	records = records.filter((_, i) => keep[i]);
	const kept = rows.filter((_, i) => keep[i]);
	const db = getDb();
	const now = new Date().toISOString();
	db.transaction((tx) => {
		records.forEach((fields, i) => {
			const entityId = kept[i]?.entityId ?? '';
			tx.insert(t.manualEntries)
				.values({
					game,
					kind,
					entityId,
					fields,
					mode,
					note: 'bulk import',
					createdBy: user.id,
					createdAt: now,
				})
				.run();
		});
		tx.insert(t.auditLog)
			.values({
				userId: user.id,
				action: `manual.import.${mode}`,
				game,
				kind,
				entityId: null,
				before: null,
				after: { count: records.length },
				at: now,
			})
			.run();
	});
	await runJob('merge-manual', true, { game, kind });
	return { rows, saved: records.length };
}

/**
 * The Game data page's tabs (mockup Admin-Data.dc.html): each URL slug and the manual kind it edits.
 * Bangboo and materials are catalog items, so they carry their catalog kind.
 */
export const EDIT_TABS = [
	{ slug: 'characters', label: 'Characters', kind: 'characters' },
	{ slug: 'weapons', label: 'W-Engines', kind: 'weapons' },
	{ slug: 'bangboo', label: 'Bangboo', kind: 'catalog', catalogKind: 'bangboo' },
	{ slug: 'banners', label: 'Banners', kind: 'banners' },
	{ slug: 'events', label: 'Events', kind: 'events' },
	{ slug: 'materials', label: 'Materials', kind: 'catalog', catalogKind: 'material' },
] as const satisfies readonly { slug: string; label: string; kind: ManualKind; catalogKind?: string }[];
export type EditTab = (typeof EDIT_TABS)[number];
export const editTab = (slug: string): EditTab | undefined => EDIT_TABS.find((x) => x.slug === slug);
