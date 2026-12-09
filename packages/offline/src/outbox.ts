// Offline edits (Phase 12C.2, 12C.4). An edit made offline is queued in the outbox and applied to the stored
// copy at once, so the screen shows it; the next Update sends the outbox (in order) before downloading a new
// copy, and keeps the server's answers for the banner and the list of changes that need a decision.
import type { ChangeAnswer, GameId, GoalRow, OfflineChange, SavedTeamRow, Snapshot } from '@gp/core';
import type { CopyStore, Fetch } from './index';

export type OutboxStatus = 'pending' | 'applied' | 'conflict' | 'rejected';
/** An outbox row: the change, where it stands, and the server's answer once sent. */
export interface OutboxRow extends OfflineChange {
	status: OutboxStatus;
	result: ChangeAnswer | null;
}

/** A device-made id: the outbox row's id, and "c:<uuid>" for a goal or team created offline. */
export const newId = () => crypto.randomUUID();
export const newEntityId = () => `c:${crypto.randomUUID()}`;
const key = (c: Pick<OfflineChange, 'kind' | 'entityId'>) => `${c.kind}:${c.entityId}`;

/**
 * Applies a change to a copy (a pure function: returns a new snapshot). What the offline screens read:
 * the wishlist rows, the saved teams on the Team page, and the goals in `own`.
 */
export function applyLocally(snap: Snapshot, c: OfflineChange): Snapshot {
	const next: Snapshot = structuredClone(snap);
	if (c.kind === 'wishlist' && c.op === 'put') {
		const row = {
			characterId: c.entityId,
			wanted: Boolean(c.body?.wanted),
			planned: Boolean(c.body?.planned),
			withWeapon: Boolean(c.body?.withWeapon),
		};
		const i = next.wishlist.findIndex((w) => w.characterId === c.entityId);
		if (i >= 0) next.wishlist[i] = row;
		else next.wishlist.push(row);
	}
	if (c.kind === 'saved_team') {
		next.pages ??= {};
		next.pages.team ??= { saved: [], bangboo: [] };
		const saved = next.pages.team.saved.filter((s) => String(s.id) !== c.entityId);
		if (c.op === 'put') {
			const old = next.pages.team.saved.find((s) => String(s.id) === c.entityId);
			const row: SavedTeamRow = {
				id: old?.id ?? c.entityId,
				members: (c.body?.members as string[]) ?? [],
				buddy: (c.body?.buddy as string) ?? null,
				assignedTo: (c.body?.assignedTo as string) ?? null,
				score: (c.body?.score as number) ?? null,
			};
			// Keep the team's place in the list when edited; a new one goes first, like the web's newest-first.
			const at = next.pages.team.saved.findIndex((s) => String(s.id) === c.entityId);
			if (at >= 0) saved.splice(at, 0, row);
			else saved.unshift(row);
		}
		next.pages.team.saved = saved;
	}
	if (c.kind === 'goal') {
		next.own ??= { versions: {}, goals: [] };
		const goals = next.own.goals.filter((g) => String(g.id) !== c.entityId);
		if (c.op === 'put')
			goals.push({
				id: c.entityId,
				target: c.body?.target as GoalRow['target'],
				dueAt: (c.body?.dueAt as string) ?? null,
			});
		next.own.goals = goals;
	}
	// Settings have no offline screen: nothing to show, the change is only sent.
	return next;
}

/**
 * Queues an offline edit and applies it to the stored copy. A second edit of the same thing before it was
 * sent replaces the first (keeping the version the first was based on); creating something and deleting it
 * again cancels both. The copy's ETag is marked local, so the next Update downloads the server's copy even
 * if the server rejects the change.
 */
export async function queueChange(
	store: CopyStore,
	change: Omit<OfflineChange, 'id' | 'baseVersion' | 'changedAt'> & { changedAt?: string },
): Promise<void> {
	const stored = await store.snapshot(change.game);
	if (!stored) throw new Error('No local copy to edit');
	const snap = JSON.parse(stored.body) as Snapshot;
	const pending = (await store.outbox()).find(
		(r) => r.status === 'pending' && r.game === change.game && key(r) === key(change),
	);
	const full: OfflineChange = {
		id: pending?.id ?? newId(),
		...change,
		// The version of the row in the copy; null for a row that doesn't exist on the server yet.
		baseVersion: pending
			? pending.baseVersion
			: change.entityId.startsWith('c:')
				? null
				: (snap.own?.versions[key(change)] ?? null),
		changedAt: change.changedAt ?? new Date().toISOString(),
	};
	if (pending && change.op === 'delete' && pending.baseVersion === null && change.entityId.startsWith('c:'))
		await store.dropOutbox(pending.id); // made and removed offline: the server never needs to hear of it
	else await store.putOutbox({ ...full, status: 'pending', result: null });
	const patched = applyLocally(snap, full);
	await store.putSnapshot(
		change.game,
		`local-${stored.etag}`,
		stored.schema,
		stored.builtAt,
		JSON.stringify(patched),
	);
}

/** "kind:entityId" of every change not sent yet, for the "not sent yet" marks. */
export async function pendingKeys(store: CopyStore, game: GameId): Promise<Set<string>> {
	return new Set(
		(await store.outbox()).filter((r) => r.game === game && r.status === 'pending').map((r) => key(r)),
	);
}

export interface SendResult {
	sent: number;
	conflicts: OutboxRow[]; // answered "conflict": shown once in the banner
	rejected: OutboxRow[]; // kept in the list with Retry and Discard
}

/**
 * Sends every pending change, in order, in batches of 200 (12C.4). Applied and conflicting rows leave the
 * outbox (their answers are returned for the banner); rejected rows stay for Retry/Discard. A network failure
 * throws and leaves everything pending; resending is safe because the server applies each id once.
 */
export async function sendOutbox(
	server: string,
	token: string,
	store: CopyStore,
	fetch: Fetch,
): Promise<SendResult> {
	const pending = (await store.outbox()).filter((r) => r.status === 'pending');
	const out: SendResult = { sent: 0, conflicts: [], rejected: [] };
	for (let i = 0; i < pending.length; i += 200) {
		const batch = pending.slice(i, i + 200);
		const res = await fetch(`${server}/api/app/changes`, {
			method: 'POST',
			headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
			body: JSON.stringify({
				deviceNow: new Date().toISOString(),
				changes: batch.map(({ status: _s, result: _r, ...c }) => c),
			}),
		});
		if (!res.ok) throw new Error(`changes: HTTP ${res.status}`);
		const { answers } = (await res.json()) as { answers: ChangeAnswer[] };
		for (const [j, row] of batch.entries()) {
			const answer = answers[j];
			if (!answer) continue; // not answered: stays pending for the next Update
			const done: OutboxRow = { ...row, status: answer.status, result: answer };
			out.sent++;
			if (answer.status === 'rejected') {
				await store.putOutbox(done);
				out.rejected.push(done);
				continue;
			}
			if (answer.status === 'conflict') out.conflicts.push(done);
			await store.dropOutbox(row.id);
		}
	}
	return out;
}

/** The rejected changes still waiting for a decision. */
export async function rejectedChanges(store: CopyStore): Promise<OutboxRow[]> {
	return (await store.outbox()).filter((r) => r.status === 'rejected');
}

/** Retry: back to pending under a new id (the server remembers the old id's answer). */
export async function retryChange(store: CopyStore, id: string): Promise<void> {
	const row = (await store.outbox()).find((r) => r.id === id);
	if (!row) return;
	const fresh = newId();
	await store.renameOutbox(id, fresh);
	await store.putOutbox({ ...row, id: fresh, status: 'pending', result: null });
}

/** Discard: forget the change. The next Update's copy shows the server's data again. */
export async function discardChange(store: CopyStore, id: string): Promise<void> {
	await store.dropOutbox(id);
}

/** The banner's sentence for a send (12C.4). */
export function sendSummary(r: SendResult): string | null {
	if (!r.sent) return null;
	const parts = [`${r.sent} offline change${r.sent === 1 ? '' : 's'} sent`];
	if (r.conflicts.length) {
		const first = r.conflicts[0]?.result;
		parts.push(
			r.conflicts.length === 1 && first && 'message' in first
				? `1 change conflicted: ${first.message}`
				: `${r.conflicts.length} changes conflicted`,
		);
	}
	if (r.rejected.length) parts.push(`${r.rejected.length} couldn't be applied (see Offline changes)`);
	return parts.join(' · ');
}
