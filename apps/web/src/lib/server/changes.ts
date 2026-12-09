// Offline edits arriving from the apps (Phase 12C.3). Each change is applied once (by its id), in the order
// it was made, and answered: applied, conflict (with which side was kept) or rejected. When both sides
// changed a row, the newer change wins, judged on the server's clock: the device's times are corrected by
// the difference between its clock and ours. A delete beats an edit; teams and goals made on both sides are
// all kept (they are new rows). A rejected change doesn't stop the ones after it.
import {
	type ChangeAnswer,
	type GameId,
	OFFLINE_KINDS,
	type OfflineChange,
	type OfflineKind,
} from '@gp/core';
import { getDb, t } from '@gp/db';
import { emit } from '@gp/db/events';
import { and, eq, lt } from 'drizzle-orm';
import { readSettings } from './cache.ts';

/** How long applied change ids are kept to answer retries (12C.3). */
export const APPLIED_KEEP_DAYS = 30;
/** At most this many changes per request; the app sends more in further requests. */
export const MAX_BATCH = 200;
const ASSIGN = /^(shiyu:[AB]|assault:[123])?$/;
const SETTING_KEY = /^[A-Za-z][\w.-]{0,63}$/;

type Db = ReturnType<typeof getDb>;
/** What the server holds for an entity: its version and when it last changed (null for old rows). */
type Current = { version: number; updatedAt: string | null; row: unknown } | undefined;
class Rejected extends Error {}

/**
 * Applies a batch for one device. `skewMs` = server clock − device clock (from the request's deviceNow),
 * added to each change's time. Returns one answer per change, in order.
 */
export function applyChanges(
	device: { id: number; profileId: number },
	changes: OfflineChange[],
	skewMs: number,
	opts: { games: readonly string[]; now?: Date },
): { answers: ChangeAnswer[]; wishlistChanged: boolean } {
	const now = opts.now ?? new Date();
	const db = getDb();
	// Forget ids older than the retry window (a device offline longer than that re-sends as new changes).
	const cutoff = new Date(now.getTime() - APPLIED_KEEP_DAYS * 86_400_000).toISOString();
	db.delete(t.appliedChanges).where(lt(t.appliedChanges.createdAt, cutoff)).run();
	let wishlistChanged = false;
	const answers = changes.slice(0, MAX_BATCH).map((change) => {
		const seen = db
			.select()
			.from(t.appliedChanges)
			.where(eq(t.appliedChanges.id, String(change?.id)))
			.get();
		if (seen) return seen.answer as ChangeAnswer; // a retry: the first answer again, nothing re-applied
		let answer: ChangeAnswer;
		try {
			const at = checkChange(change) + skewMs;
			if (!opts.games.includes(change.game)) throw new Rejected('Unknown game');
			// One change = one transaction: it applies whole or not at all.
			answer = db.transaction((tx) => apply(tx as unknown as Db, device.profileId, change, at));
			if (change.kind === 'wishlist' && answer.status !== 'rejected') wishlistChanged = true;
		} catch (e) {
			if (!(e instanceof Rejected)) throw e;
			answer = { id: String(change?.id ?? ''), status: 'rejected', message: e.message };
		}
		if (answer.id)
			db.insert(t.appliedChanges)
				.values({ id: answer.id, deviceId: device.id, answer, createdAt: now.toISOString() })
				.run();
		return answer;
	});
	if (wishlistChanged) emit(db, 'wishlist.changed', { profileId: device.profileId, origin: 'app' });
	return { answers, wishlistChanged };
}

/** Shape checks shared by every kind; returns the change's time in ms (device clock). */
function checkChange(c: OfflineChange): number {
	if (!c || typeof c.id !== 'string' || !/^[\w-]{8,64}$/.test(c.id)) throw new Rejected('Bad change id');
	if (!OFFLINE_KINDS.includes(c.kind as OfflineKind))
		throw new Rejected(`${c.kind} can't be changed offline`);
	if (c.op !== 'put' && c.op !== 'delete') throw new Rejected('Unknown operation');
	if (typeof c.entityId !== 'string' || !c.entityId || c.entityId.length > 80) throw new Rejected('Bad id');
	if (c.op === 'put' && (typeof c.body !== 'object' || c.body === null))
		throw new Rejected('Nothing to save');
	if (c.body && JSON.stringify(c.body).length > 10_000) throw new Rejected('Too large');
	if (c.baseVersion !== null && !Number.isInteger(c.baseVersion)) throw new Rejected('Bad version');
	const at = Date.parse(c.changedAt);
	if (Number.isNaN(at)) throw new Rejected('Bad time');
	return at;
}

/**
 * Who wins (12C.1): no change on the server since the copy → apply; otherwise the newer change wins.
 * Returns 'apply' (no conflict), 'yours' (conflict, the device's change is applied) or 'server'.
 */
export function resolve(base: number | null, cur: Current, at: number, op: 'put' | 'delete') {
	if (!cur) return base === null || op === 'delete' ? 'apply' : 'gone';
	if (base === cur.version) return 'apply';
	if (op === 'delete') return 'yours'; // a delete beats an edit
	return Date.parse(cur.updatedAt ?? '1970-01-01') <= at ? 'yours' : 'server';
}

function apply(db: Db, profileId: number, c: OfflineChange, at: number): ChangeAnswer {
	const kind = KINDS[c.kind];
	const cur = kind.current(db, profileId, c);
	const outcome = resolve(c.baseVersion, cur, at, c.op);
	const when = new Date(at).toISOString();
	if (outcome === 'gone')
		return {
			id: c.id,
			status: 'conflict',
			kept: 'server',
			version: null,
			server: null,
			message: `This ${LABEL[c.kind]} was deleted on the web; the delete was kept`,
		};
	if (outcome === 'server')
		return {
			id: c.id,
			status: 'conflict',
			kept: 'server',
			version: cur?.version ?? null,
			server: cur?.row ?? null,
			message: `This ${LABEL[c.kind]} was also changed on the web, later; the web's version was kept`,
		};
	if (c.op === 'delete') {
		if (cur) kind.remove(db, profileId, c);
		return outcome === 'yours'
			? {
					id: c.id,
					status: 'conflict',
					kept: 'yours',
					version: null,
					server: cur?.row ?? null,
					message: `This ${LABEL[c.kind]} was changed on the web, but deleting it wins`,
				}
			: { id: c.id, status: 'applied', version: 0 };
	}
	const version = (cur?.version ?? 0) + 1;
	const serverId = kind.put(db, profileId, c, version, when, cur);
	return outcome === 'yours'
		? {
				id: c.id,
				status: 'conflict',
				kept: 'yours',
				version,
				server: cur?.row ?? null,
				message: `This ${LABEL[c.kind]} was also changed on the web; your change was newer and was kept`,
			}
		: { id: c.id, status: 'applied', version, ...(serverId ? { serverId } : {}) };
}

const LABEL: Record<OfflineKind, string> = {
	wishlist: 'wishlist entry',
	goal: 'goal',
	saved_team: 'team',
	setting: 'setting',
};

/** Per kind: read the server's row, write the device's version, delete. Each checks the body first. */
interface KindOps {
	current(db: Db, profileId: number, c: OfflineChange): Current;
	put(
		db: Db,
		profileId: number,
		c: OfflineChange,
		version: number,
		when: string,
		cur: Current,
	): string | undefined;
	remove(db: Db, profileId: number, c: OfflineChange): void;
}

const bool = (v: unknown, name: string) => {
	if (typeof v !== 'boolean') throw new Rejected(`${name} must be true or false`);
	return v;
};

/** Rows made offline have ids "c:<uuid>" until the server answers; they are found by client_id. */
const byId = <T extends typeof t.goals | typeof t.savedTeams>(
	table: T,
	profileId: number,
	c: OfflineChange,
) =>
	and(
		eq(table.profileId, profileId),
		eq(table.game, c.game),
		c.entityId.startsWith('c:') ? eq(table.clientId, c.entityId) : eq(table.id, Number(c.entityId)),
	);

const KINDS: Record<OfflineKind, KindOps> = {
	wishlist: {
		current(db, profileId, c) {
			const r = db
				.select()
				.from(t.wishlist)
				.where(
					and(
						eq(t.wishlist.profileId, profileId),
						eq(t.wishlist.game, c.game),
						eq(t.wishlist.characterId, c.entityId),
					),
				)
				.get();
			return r && { version: r.version, updatedAt: r.updatedAt, row: r };
		},
		put(db, profileId, c, version, updatedAt) {
			const b = c.body ?? {};
			const flags = {
				wanted: bool(b.wanted, 'wanted'),
				planned: bool(b.planned, 'planned'),
				withWeapon: bool(b.withWeapon, 'withWeapon'),
			};
			const known = db
				.select({ id: t.characters.id })
				.from(t.characters)
				.where(and(eq(t.characters.game, c.game), eq(t.characters.id, c.entityId)))
				.get();
			if (!known) throw new Rejected('Unknown agent');
			db.insert(t.wishlist)
				.values({ profileId, game: c.game, characterId: c.entityId, ...flags, version, updatedAt })
				.onConflictDoUpdate({
					target: [t.wishlist.profileId, t.wishlist.game, t.wishlist.characterId],
					set: { ...flags, version, updatedAt },
				})
				.run();
		},
		remove() {
			throw new Rejected('Wishlist entries are switched off, not deleted');
		},
	},
	goal: {
		current(db, profileId, c) {
			const r = db
				.select()
				.from(t.goals)
				.where(byId(t.goals, profileId, c))
				.get();
			return r && { version: r.version, updatedAt: r.updatedAt, row: r };
		},
		put(db, profileId, c, version, updatedAt, cur) {
			const b = c.body ?? {};
			const target = b.target as Record<string, unknown> | undefined;
			if (
				!target ||
				(target.kind !== 'character' && target.kind !== 'weapon') ||
				typeof target.id !== 'string'
			)
				throw new Rejected('A goal needs an agent or W-Engine');
			if (
				target.level !== undefined &&
				!(Number.isInteger(target.level) && Number(target.level) >= 1 && Number(target.level) <= 60)
			)
				throw new Rejected('Level must be 1–60');
			const dueAt = typeof b.dueAt === 'string' && !Number.isNaN(Date.parse(b.dueAt)) ? b.dueAt : null;
			if (cur) {
				db.update(t.goals)
					.set({ target, dueAt, version, updatedAt })
					.where(byId(t.goals, profileId, c))
					.run();
				return;
			}
			const row = db
				.insert(t.goals)
				.values({
					profileId,
					game: c.game,
					target,
					dueAt,
					version,
					updatedAt,
					clientId: c.entityId.startsWith('c:') ? c.entityId : null,
				})
				.returning({ id: t.goals.id })
				.get();
			return String(row.id);
		},
		remove(db, profileId, c) {
			db.delete(t.goals)
				.where(byId(t.goals, profileId, c))
				.run();
		},
	},
	saved_team: {
		current(db, profileId, c) {
			const r = db
				.select()
				.from(t.savedTeams)
				.where(byId(t.savedTeams, profileId, c))
				.get();
			return r && { version: r.version, updatedAt: r.updatedAt, row: r };
		},
		put(db, profileId, c, version, updatedAt, cur) {
			const b = c.body ?? {};
			const members = b.members;
			if (
				!Array.isArray(members) ||
				members.length !== 3 ||
				!members.every((m) => typeof m === 'string' && m)
			)
				throw new Rejected('A team needs three agents');
			const assignedTo = typeof b.assignedTo === 'string' && b.assignedTo ? b.assignedTo : null;
			if (assignedTo && !ASSIGN.test(assignedTo)) throw new Rejected('Unknown assignment');
			const fields = {
				members: members as string[],
				buddy: typeof b.buddy === 'string' && b.buddy ? b.buddy : null,
				assignedTo,
				score: Number.isFinite(b.score) ? Number(b.score) : null,
				version,
				updatedAt,
			};
			if (cur) {
				db.update(t.savedTeams)
					.set(fields)
					.where(byId(t.savedTeams, profileId, c))
					.run();
				return;
			}
			const row = db
				.insert(t.savedTeams)
				.values({
					profileId,
					game: c.game,
					...fields,
					clientId: c.entityId.startsWith('c:') ? c.entityId : null,
				})
				.returning({ id: t.savedTeams.id })
				.get();
			return String(row.id);
		},
		remove(db, profileId, c) {
			db.delete(t.savedTeams)
				.where(byId(t.savedTeams, profileId, c))
				.run();
		},
	},
	setting: {
		// A key never set is new (nothing to conflict with); one set before versions existed is version 1.
		current(db, profileId, c) {
			if (!SETTING_KEY.test(c.entityId)) throw new Rejected('Bad setting name');
			const p = db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get();
			const settings = (p?.settings ?? {}) as Record<string, unknown>;
			const meta = p?.settingsMeta?.[c.entityId];
			if (!meta && !(c.entityId in settings)) return undefined;
			return {
				version: meta?.v ?? 1,
				updatedAt: meta?.at ?? null,
				row: { value: settings[c.entityId] ?? null },
			};
		},
		put(db, profileId, c, version, when) {
			writeSetting(db, profileId, c.entityId, version, when, (s) => {
				s[c.entityId] = c.body?.value ?? null;
			});
		},
		remove(db, profileId, c) {
			const meta = db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get()?.settingsMeta;
			writeSetting(
				db,
				profileId,
				c.entityId,
				(meta?.[c.entityId]?.v ?? 1) + 1,
				new Date().toISOString(),
				(s) => {
					delete s[c.entityId];
				},
			);
		},
	},
};

function writeSetting(
	db: Db,
	profileId: number,
	key: string,
	version: number,
	at: string,
	fn: (s: Record<string, unknown>) => void,
) {
	const p = db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get();
	if (!p) throw new Rejected('Unknown profile');
	const settings = { ...readSettings(profileId) };
	fn(settings);
	db.update(t.profiles)
		.set({ settings, settingsMeta: { ...p.settingsMeta, [key]: { v: version, at } } })
		.where(eq(t.profiles.id, profileId))
		.run();
}

/** Versions and goals for the snapshot's `own` field (12C.3). */
export function ownData(profileId: number, game: GameId) {
	const db = getDb();
	const versions: Record<string, number> = {};
	for (const w of db
		.select()
		.from(t.wishlist)
		.where(and(eq(t.wishlist.profileId, profileId), eq(t.wishlist.game, game)))
		.all())
		versions[`wishlist:${w.characterId}`] = w.version;
	const goals = db
		.select()
		.from(t.goals)
		.where(and(eq(t.goals.profileId, profileId), eq(t.goals.game, game)))
		.all();
	for (const g of goals) versions[`goal:${g.id}`] = g.version;
	for (const s of db
		.select()
		.from(t.savedTeams)
		.where(and(eq(t.savedTeams.profileId, profileId), eq(t.savedTeams.game, game)))
		.all())
		versions[`saved_team:${s.id}`] = s.version;
	const p = db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get();
	for (const key of Object.keys((p?.settings ?? {}) as object))
		versions[`setting:${key}`] = p?.settingsMeta?.[key]?.v ?? 1;
	return {
		versions,
		goals: goals.map((g) => ({
			id: g.id,
			target: g.target as { kind: 'character' | 'weapon'; id: string; level?: number },
			dueAt: g.dueAt,
			version: g.version,
		})),
	};
}
