// Server side of the desktop and mobile apps (Phase 12B.3): device tokens, the snapshot (the apps' local
// copy), app icons, the tray summary, app alerts and phone pairing codes. Tokens and codes are 32 random
// bytes, shown once and stored only as SHA-256 hashes, like sessions.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { GameId, Snapshot, SnapshotIcon } from '@gp/core';
import { dataDir, getDb, t } from '@gp/db';
import { buildSnapshot } from '@gp/ui/data';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { hashToken } from './auth.ts';
import { ownData } from './changes.ts';
import { pullsData } from './pulls.ts';
import { serverReader } from './reader.ts';

/** The app version this server is from (set at image build time), and the oldest app it still serves. */
export const SERVER_VERSION = process.env.GP_VERSION || '0.1.0';
export const MIN_APP_VERSION = '0.1.0';
/** Pairing codes live five minutes. */
export const PAIR_TTL_MS = 5 * 60_000;

const newToken = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');

// ── Devices ──

export function registerDevice(userId: number, profileId: number, name: string, platform: string) {
	const token = newToken();
	const row = getDb()
		.insert(t.devices)
		.values({
			userId,
			profileId,
			name: name.slice(0, 80) || 'App',
			platform: platform.slice(0, 20) || 'unknown',
			tokenHash: hashToken(token),
		})
		.returning({ id: t.devices.id })
		.get();
	return { deviceId: row.id, token };
}

/** The device behind an `Authorization: Bearer <token>` header (and marks it seen), or null. */
export function deviceFrom(request: Request) {
	const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
	if (!token) return null;
	const db = getDb();
	const d = db
		.select()
		.from(t.devices)
		.where(eq(t.devices.tokenHash, hashToken(token)))
		.get();
	if (d)
		db.update(t.devices).set({ lastSeenAt: new Date().toISOString() }).where(eq(t.devices.id, d.id)).run();
	return d ?? null;
}

export const listDevices = (userId: number) =>
	getDb()
		.select({
			id: t.devices.id,
			name: t.devices.name,
			platform: t.devices.platform,
			createdAt: t.devices.createdAt,
			lastSeenAt: t.devices.lastSeenAt,
		})
		.from(t.devices)
		.where(eq(t.devices.userId, userId))
		.orderBy(desc(t.devices.lastSeenAt))
		.all();

/** Removing a device deletes its token: the app has to be paired or signed in again. */
export const removeDevice = (userId: number, id: number) =>
	getDb()
		.delete(t.devices)
		.where(and(eq(t.devices.id, id), eq(t.devices.userId, userId)))
		.run();

// ── Snapshot and icons ──

/** Snapshot icon kinds → the worker's icon cache folders (2.5). */
const ICON_DIRS: Record<SnapshotIcon['kind'], string> = {
	character: 'characters',
	weapon: 'weapons',
	item: 'catalog',
};
/** Hashes of cached icon files, by path + size + mtime, so a snapshot rebuild only re-reads changed files. */
const iconHashes = new Map<string, string>();

function iconList(game: string): SnapshotIcon[] {
	const out: SnapshotIcon[] = [];
	for (const [kind, dir] of Object.entries(ICON_DIRS) as [SnapshotIcon['kind'], string][]) {
		const folder = join(dataDir(), 'icons', game, dir);
		let files: string[] = [];
		try {
			files = readdirSync(folder);
		} catch {
			continue; // no icons cached yet for this kind
		}
		for (const f of files) {
			const path = join(folder, f);
			const st = statSync(path);
			const key = `${path}:${st.size}:${st.mtimeMs}`;
			let hash = iconHashes.get(key);
			if (!hash) {
				hash = new Bun.CryptoHasher('sha256').update(readFileSync(path)).digest('hex').slice(0, 16);
				iconHashes.set(key, hash);
			}
			out.push({ kind, id: f.replace(/\.[a-z]+$/i, ''), hash });
		}
	}
	return out;
}

export async function snapshotFor(profileId: number, game: GameId): Promise<Snapshot> {
	const db = getDb();
	const profile = db
		.select({ name: t.profiles.name })
		.from(t.profiles)
		.where(eq(t.profiles.id, profileId))
		.get();
	const engine = Object.fromEntries(
		db
			.select()
			.from(t.engineCache)
			.where(eq(t.engineCache.profileId, profileId))
			.all()
			.map((r) => [`${r.kind}:${r.key}`, r.data]),
	);
	return buildSnapshot(serverReader(profileId, game), {
		profileId,
		profileName: profile?.name ?? '',
		events: db.select().from(t.events).where(eq(t.events.game, game)).all() as unknown as Snapshot['events'],
		engine,
		icons: iconList(game),
		pages: {
			pulls: (await pullsData(profileId, game, null)) as unknown as Record<string, unknown>,
			team: {
				saved: db
					.select()
					.from(t.savedTeams)
					.where(and(eq(t.savedTeams.profileId, profileId), eq(t.savedTeams.game, game)))
					.all(),
				bangboo: db
					.select({ id: t.catalog.id, name: t.catalog.name })
					.from(t.catalog)
					.where(and(eq(t.catalog.game, game), eq(t.catalog.kind, 'bangboo')))
					.all()
					.sort((a, b) => a.name.localeCompare(b.name)),
			},
		},
		// 12C: row versions and goals, so the app can edit offline and the server can spot conflicts.
		own: ownData(profileId, game),
	});
}

/** One cached icon as a 160 px WebP (sharp), or null when the cache has none. */
export async function iconWebp(game: string, kind: string, id: string): Promise<Uint8Array | null> {
	const dir = ICON_DIRS[kind as SnapshotIcon['kind']];
	if (!dir || !/^[\w.-]+$/.test(id)) return null;
	const folder = join(dataDir(), 'icons', game, dir);
	let file: string | undefined;
	try {
		file = readdirSync(folder).find((f) => f.replace(/\.[a-z]+$/i, '') === id);
	} catch {
		return null;
	}
	if (!file) return null;
	const sharp = (await import('sharp')).default;
	return new Uint8Array(
		await sharp(join(folder, file)).resize(160, 160, { fit: 'cover' }).webp({ quality: 80 }).toBuffer(),
	);
}

// ── Tray summary and app alerts ──

/** Per game: stamina, pulls on hand and today's check-in, from the latest HoYoLAB readings. */
export function traySummary(profileId: number) {
	const db = getDb();
	const today = new Date().toISOString().slice(0, 10);
	return db
		.select()
		.from(t.accounts)
		.where(eq(t.accounts.profileId, profileId))
		.all()
		.map((a) => {
			const state = (kind: string) =>
				(db
					.select()
					.from(t.accountState)
					.where(and(eq(t.accountState.accountId, a.id), eq(t.accountState.kind, kind)))
					.get()?.data ?? null) as Record<string, unknown> | null;
			const notes = state('notes') as { battery?: { current: number; max: number } } | null;
			const gacha = state('gacha') as {
				currencies?: { polychrome?: number; encryptedTapes?: number };
			} | null;
			const checkin = db
				.select()
				.from(t.checkins)
				.where(
					and(
						eq(t.checkins.profileId, profileId),
						eq(t.checkins.game, a.game ?? 'zzz'),
						eq(t.checkins.day, today),
					),
				)
				.get();
			const poly = gacha?.currencies?.polychrome ?? 0;
			return {
				game: a.game ?? 'zzz',
				stamina: notes?.battery ? `${notes.battery.current}/${notes.battery.max}` : null,
				pulls: gacha ? Math.floor(poly / 160) + (gacha.currencies?.encryptedTapes ?? 0) : null,
				checkedIn: !!checkin,
			};
		});
}

export function unreadAlerts(profileId: number, since?: string | null) {
	return getDb()
		.select()
		.from(t.appAlerts)
		.where(
			and(
				eq(t.appAlerts.profileId, profileId),
				isNull(t.appAlerts.readAt),
				...(since ? [gt(t.appAlerts.createdAt, since)] : []),
			),
		)
		.orderBy(t.appAlerts.createdAt)
		.limit(50)
		.all();
}

export function markAlertsRead(profileId: number, ids: number[]) {
	const now = new Date().toISOString();
	for (const id of ids)
		getDb()
			.update(t.appAlerts)
			.set({ readAt: now })
			.where(and(eq(t.appAlerts.id, id), eq(t.appAlerts.profileId, profileId)))
			.run();
}

// ── Pairing ──

export function createPairingCode(userId: number, profileId: number, now = Date.now()) {
	const code = newToken();
	getDb()
		.insert(t.pairingCodes)
		.values({
			codeHash: hashToken(code),
			userId,
			profileId,
			expiresAt: new Date(now + PAIR_TTL_MS).toISOString(),
		})
		.run();
	return { code, expiresAt: new Date(now + PAIR_TTL_MS).toISOString() };
}

/** Uses a pairing code: valid once, for five minutes. Returns who it was for, or null. */
export function usePairingCode(code: string, now = Date.now()) {
	const db = getDb();
	const row = db
		.select()
		.from(t.pairingCodes)
		.where(eq(t.pairingCodes.codeHash, hashToken(code)))
		.get();
	if (!row || row.usedAt || Date.parse(row.expiresAt) < now) return null;
	db.update(t.pairingCodes)
		.set({ usedAt: new Date(now).toISOString() })
		.where(eq(t.pairingCodes.codeHash, row.codeHash))
		.run();
	return { userId: row.userId, profileId: row.profileId };
}
