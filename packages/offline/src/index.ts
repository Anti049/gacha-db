// The apps' local copy (Phase 12B.7), shared by the live app (apps/web native/copy.ts refreshes it in the
// background) and the offline app (apps/native reads it, and its Update button refreshes it). Storage and the
// HTTP client are passed in, so the logic is tested with in-memory stand-ins; inside the apps they are the
// Tauri sql plugin (offline.db in the app's data folder) and the Tauri http plugin.
import { type GameId, SNAPSHOT_SCHEMA, type Snapshot, type SnapshotIcon } from '@gp/core';
import { type GameReader, snapshotReader } from '@gp/ui/data';
import type { OutboxRow } from './outbox';

/** Where the copy is kept: one snapshot per game, and icons by kind and id with their hash. */
export interface CopyStore {
	snapshot(game: GameId): Promise<{ etag: string; schema: number; builtAt: string; body: string } | null>;
	putSnapshot(game: GameId, etag: string, schema: number, builtAt: string, body: string): Promise<void>;
	iconHashes(): Promise<Map<string, string>>; // "kind/id" → hash
	putIcon(kind: string, id: string, hash: string, base64: string): Promise<void>;
	icons(): Promise<Map<string, string>>; // "kind/id" → base64 WebP
	games(): Promise<{ game: GameId; builtAt: string }[]>;
	// The outbox (12C.2): offline changes in the order they were made.
	outbox(): Promise<OutboxRow[]>;
	putOutbox(row: OutboxRow): Promise<void>; // insert, or replace the row with the same id in place
	renameOutbox(id: string, newId: string): Promise<void>; // keeps its place in the order
	dropOutbox(id: string): Promise<void>;
}
export type Fetch = (
	url: string,
	init?: { headers?: Record<string, string>; method?: 'GET' | 'POST'; body?: string },
) => Promise<Response>;

/** Bytes → base64 in chunks (a spread of a large array would overflow the argument limit). */
export function toBase64(bytes: Uint8Array): string {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

export type RefreshResult = 'current' | 'updated' | 'app-too-old';

/**
 * Downloads the copy for one game when the server has a newer one (ETag), then every icon whose hash changed.
 * A snapshot with another schema is not stored: the old copy stays and the app asks for an update.
 */
export async function refreshCopy(
	server: string,
	token: string,
	game: GameId,
	store: CopyStore,
	fetch: Fetch,
): Promise<RefreshResult> {
	const auth = { authorization: `Bearer ${token}` };
	const have = await store.snapshot(game);
	const res = await fetch(`${server}/api/app/snapshot?game=${game}`, {
		headers: have ? { ...auth, 'if-none-match': `"${have.etag}"` } : auth,
	});
	if (res.status === 304) return 'current';
	if (!res.ok) throw new Error(`snapshot: HTTP ${res.status}`);
	const body = await res.text();
	const snap = JSON.parse(body) as Snapshot;
	if (snap.schema !== SNAPSHOT_SCHEMA) return 'app-too-old';
	await store.putSnapshot(game, snap.etag, snap.schema, snap.syncedAt, body);
	const known = await store.iconHashes();
	for (const icon of snap.icons) {
		if (known.get(`${icon.kind}/${icon.id}`) === icon.hash) continue; // unchanged since the last download
		const img = await fetch(`${server}/api/app/icons/${icon.kind}/${icon.id}.webp?game=${game}`, {
			headers: auth,
		});
		if (!img.ok) continue; // a missing icon shows the initials tile instead
		await store.putIcon(icon.kind, icon.id, icon.hash, toBase64(new Uint8Array(await img.arrayBuffer())));
	}
	return 'updated';
}

/** The stored copy of one game as a GameReader for the shared screens, with icons as data: URLs. */
export async function readCopy(
	game: GameId,
	store: CopyStore,
): Promise<{ reader: GameReader; snapshot: Snapshot } | null> {
	const row = await store.snapshot(game);
	if (!row) return null;
	const snapshot = JSON.parse(row.body) as Snapshot;
	const icons = await store.icons();
	const src = (kind: SnapshotIcon['kind'], id: string) => {
		const b64 = icons.get(`${kind}/${id}`);
		return b64 ? `data:image/webp;base64,${b64}` : null;
	};
	return { reader: snapshotReader(snapshot, src), snapshot };
}

/** An in-memory store (tests, and the offline app before its database is open). */
export function memoryStore(): CopyStore {
	const snaps = new Map<GameId, { etag: string; schema: number; builtAt: string; body: string }>();
	const icons = new Map<string, { hash: string; b64: string }>();
	let outbox: OutboxRow[] = [];
	return {
		snapshot: async (game) => snaps.get(game) ?? null,
		putSnapshot: async (game, etag, schema, builtAt, body) => {
			snaps.set(game, { etag, schema, builtAt, body });
		},
		iconHashes: async () => new Map([...icons].map(([k, v]) => [k, v.hash])),
		putIcon: async (kind, id, hash, b64) => {
			icons.set(`${kind}/${id}`, { hash, b64 });
		},
		icons: async () => new Map([...icons].map(([k, v]) => [k, v.b64])),
		games: async () => [...snaps].map(([game, s]) => ({ game, builtAt: s.builtAt })),
		outbox: async () => outbox.map((r) => ({ ...r })),
		putOutbox: async (row) => {
			const i = outbox.findIndex((r) => r.id === row.id);
			if (i >= 0) outbox[i] = { ...row };
			else outbox.push({ ...row });
		},
		renameOutbox: async (id, newId) => {
			outbox = outbox.map((r) => (r.id === id ? { ...r, id: newId } : r));
		},
		dropOutbox: async (id) => {
			outbox = outbox.filter((r) => r.id !== id);
		},
	};
}

/** The real store: offline.db in the app's data folder, through the Tauri sql plugin. */
export async function sqlStore(): Promise<CopyStore> {
	const { default: Database } = await import('@tauri-apps/plugin-sql');
	const db = await Database.load('sqlite:offline.db');
	await db.execute(
		'CREATE TABLE IF NOT EXISTS snapshot (game TEXT PRIMARY KEY, etag TEXT NOT NULL, schema INTEGER NOT NULL, built_at TEXT NOT NULL, body TEXT NOT NULL)',
	);
	await db.execute(
		'CREATE TABLE IF NOT EXISTS icons (kind TEXT NOT NULL, id TEXT NOT NULL, hash TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (kind, id))',
	);
	// 12C.2: one row per offline change; rowid keeps the order they were made in.
	await db.execute(
		`CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY, game TEXT NOT NULL, kind TEXT NOT NULL,
		 entity_id TEXT NOT NULL, op TEXT NOT NULL, body TEXT, base_version INTEGER, changed_at TEXT NOT NULL,
		 status TEXT NOT NULL DEFAULT 'pending', result TEXT)`,
	);
	type Raw = {
		id: string;
		game: GameId;
		kind: OutboxRow['kind'];
		entity_id: string;
		op: OutboxRow['op'];
		body: string | null;
		base_version: number | null;
		changed_at: string;
		status: OutboxRow['status'];
		result: string | null;
	};
	return {
		snapshot: async (game) => {
			const [r] = await db.select<{ etag: string; schema: number; built_at: string; body: string }[]>(
				'SELECT etag, schema, built_at, body FROM snapshot WHERE game = $1',
				[game],
			);
			return r ? { etag: r.etag, schema: r.schema, builtAt: r.built_at, body: r.body } : null;
		},
		putSnapshot: async (game, etag, schema, builtAt, body) => {
			await db.execute('INSERT OR REPLACE INTO snapshot VALUES ($1, $2, $3, $4, $5)', [
				game,
				etag,
				schema,
				builtAt,
				body,
			]);
		},
		iconHashes: async () =>
			new Map(
				(
					await db.select<{ kind: string; id: string; hash: string }[]>('SELECT kind, id, hash FROM icons')
				).map((r) => [`${r.kind}/${r.id}`, r.hash]),
			),
		putIcon: async (kind, id, hash, b64) => {
			await db.execute('INSERT OR REPLACE INTO icons VALUES ($1, $2, $3, $4)', [kind, id, hash, b64]);
		},
		icons: async () =>
			new Map(
				(
					await db.select<{ kind: string; id: string; data: string }[]>('SELECT kind, id, data FROM icons')
				).map((r) => [`${r.kind}/${r.id}`, r.data]),
			),
		games: async () =>
			(
				await db.select<{ game: GameId; built_at: string }[]>(
					'SELECT game, built_at FROM snapshot ORDER BY built_at DESC',
				)
			).map((r) => ({ game: r.game, builtAt: r.built_at })),
		outbox: async () =>
			(await db.select<Raw[]>('SELECT * FROM outbox ORDER BY rowid')).map((r) => ({
				id: r.id,
				game: r.game,
				kind: r.kind,
				entityId: r.entity_id,
				op: r.op,
				body: r.body ? JSON.parse(r.body) : null,
				baseVersion: r.base_version,
				changedAt: r.changed_at,
				status: r.status,
				result: r.result ? JSON.parse(r.result) : null,
			})),
		putOutbox: async (r) => {
			// ON CONFLICT … DO UPDATE keeps the rowid (its place in the order); INSERT OR REPLACE would not.
			await db.execute(
				`INSERT INTO outbox VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
				 ON CONFLICT (id) DO UPDATE SET op = $5, body = $6, base_version = $7, changed_at = $8, status = $9, result = $10`,
				[
					r.id,
					r.game,
					r.kind,
					r.entityId,
					r.op,
					r.body ? JSON.stringify(r.body) : null,
					r.baseVersion,
					r.changedAt,
					r.status,
					r.result ? JSON.stringify(r.result) : null,
				],
			);
		},
		renameOutbox: async (id, newId) => {
			await db.execute('UPDATE outbox SET id = $2 WHERE id = $1', [id, newId]);
		},
		dropOutbox: async (id) => {
			await db.execute('DELETE FROM outbox WHERE id = $1', [id]);
		},
	};
}

/** The Tauri http plugin's fetch (no CORS: it runs natively), typed as the plain Fetch above. */
export async function tauriFetch(): Promise<Fetch> {
	const { fetch } = await import('@tauri-apps/plugin-http');
	return (url, init) =>
		fetch(url, {
			method: init?.method ?? 'GET',
			headers: init?.headers ?? {},
			...(init?.body !== undefined ? { body: init.body } : {}),
			connectTimeout: 10_000,
		});
}

/** Keys in the app's settings store (Tauri store plugin, settings.json). */
export const STORE_KEYS = {
	server: 'server',
	token: 'deviceToken',
	biometric: 'biometricLock',
	startup: 'startWithComputer',
	shortcut: 'quickSearchShortcut',
	notifications: 'notifications',
} as const;

export * from './outbox';
