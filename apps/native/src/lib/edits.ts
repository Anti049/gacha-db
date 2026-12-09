// Offline edits on the shared screens (Phase 12C). The pages post their forms through an `enhance` action;
// offline it is this one. Forms for data you own (wishlist, saved teams, goals) become queued changes,
// applied to the local copy at once; every other form still says it needs the server (12B.7).

import type { GameId, OfflineChange, Snapshot } from '@gp/core';
import { type CopyStore, memoryStore, newEntityId, queueChange, sqlStore } from '@gp/offline';
import { isTauri } from '@tauri-apps/api/core';
import type { Action } from 'svelte/action';
import { invalidateAll } from '$app/navigation';
import { claimed, needsServer } from './blocked';

// One store for the whole app: offline.db inside Tauri; in a plain browser (development) an in-memory one,
// kept for the session so edits still show.
let store: Promise<CopyStore> | undefined;
export const getStore = () => {
	store ??= isTauri() ? sqlStore() : Promise.resolve(memoryStore());
	return store;
};

export type Draft = Omit<OfflineChange, 'id' | 'baseVersion' | 'changedAt' | 'game'>;
const ASSIGN = /^(shiyu:[AB]|assault:[123])?$/;

/**
 * What a form post means offline (a pure function, tested): the change to queue, an error to show, or null
 * when the form is not one that works offline. `action` is the form's action (or the button's formaction).
 */
export function changeFor(action: string, fd: FormData, snap: Snapshot): Draft | { error: string } | null {
	const name = action.match(/\?\/(\w+)$/)?.[1];
	const route = action.replace(/\?\/\w+$/, '');
	const id = String(fd.get('id') ?? '');
	if (name === 'wish' && id) {
		// Same rules as the web's toggle: planning marks wanted, un-wanting clears the rest.
		const field = String(fd.get('field') ?? '') as 'wanted' | 'planned' | 'withWeapon';
		if (!['wanted', 'planned', 'withWeapon'].includes(field)) return null;
		const cur = snap.wishlist.find((w) => w.characterId === id) ?? {
			wanted: false,
			planned: false,
			withWeapon: false,
		};
		const next = {
			wanted: cur.wanted,
			planned: cur.planned,
			withWeapon: cur.withWeapon,
			[field]: !cur[field],
		};
		if (field === 'planned' && next.planned) next.wanted = true;
		if (field === 'withWeapon' && next.withWeapon) next.planned = next.wanted = true;
		if (field === 'wanted' && !next.wanted) next.planned = next.withWeapon = false;
		return { kind: 'wishlist', entityId: id, op: 'put', body: next };
	}
	// Team actions come from the Team page (relative "?/save") or its route.
	const onTeam = route === '' || route.endsWith('/team');
	if (name === 'save' && onTeam) {
		const members = String(fd.get('members') ?? '')
			.split(',')
			.filter(Boolean);
		if (members.length !== 3) return { error: 'A team needs three agents' };
		const assignedTo = String(fd.get('assignedTo') ?? '');
		return {
			kind: 'saved_team',
			entityId: newEntityId(),
			op: 'put',
			body: {
				members,
				buddy: String(fd.get('buddy') ?? '') || null,
				score: Number(fd.get('score')) || null,
				assignedTo: ASSIGN.test(assignedTo) ? assignedTo || null : null,
			},
		};
	}
	const team = snap.pages?.team?.saved.find((s) => String(s.id) === id);
	if (name === 'assign' && onTeam && team) {
		const assignedTo = String(fd.get('assignedTo') ?? '');
		if (!ASSIGN.test(assignedTo)) return { error: 'Unknown assignment' };
		const { version: _v, ...row } = team;
		return { kind: 'saved_team', entityId: id, op: 'put', body: { ...row, assignedTo: assignedTo || null } };
	}
	if (name === 'delete' && onTeam && team)
		return { kind: 'saved_team', entityId: id, op: 'delete', body: null };
	if (name === 'add' && route.endsWith('/goals') && id)
		return {
			kind: 'goal',
			entityId: newEntityId(),
			op: 'put',
			body: { target: { kind: 'character', id, level: 60 }, dueAt: null },
		};
	if (name === 'remove' && route.endsWith('/goals') && snap.own?.goals.some((g) => String(g.id) === id))
		return { kind: 'goal', entityId: id, op: 'delete', body: null };
	return null;
}

/** The game of the offline screen this form is on (/offline/<game>/…). */
const gameHere = () => location.pathname.split('/')[2] as GameId;

/** The form actions that can work offline (the rest keep needsServer's note). */
const OFFLINE_ACTIONS = /\?\/(wish|save|assign|delete|add|remove)$/;

/** The `enhance` action for offline screens: queue what can change offline, block the rest. */
export const offlineEdits: Action<HTMLFormElement> = (form) => {
	const blocked = needsServer(form); // still stops every real post
	const onSubmit = async (e: SubmitEvent) => {
		const button = e.submitter as HTMLButtonElement | null;
		const action = button?.getAttribute('formaction') ?? form.getAttribute('action') ?? '';
		if (!OFFLINE_ACTIONS.test(action)) return; // needsServer says it needs the server
		claimed.add(e); // decided here, synchronously, before needsServer's listener runs
		e.preventDefault();
		const fd = new FormData(form, button);
		form.querySelector('.needs-server')?.remove();
		const s = await getStore();
		const stored = await s.snapshot(gameHere());
		const change = stored && changeFor(action, fd, JSON.parse(stored.body) as Snapshot);
		if (!change) {
			note(form, 'Needs your server: this works again when the app is live.');
			return;
		}
		if ('error' in change) {
			note(form, change.error);
			return;
		}
		await queueChange(s, { ...change, game: gameHere() });
		await invalidateAll();
	};
	// Capture phase: decide before needsServer's note appears; it still prevents the real post.
	form.addEventListener('submit', onSubmit, { capture: true });
	return {
		destroy: () => {
			form.removeEventListener('submit', onSubmit, { capture: true });
			blocked?.destroy?.();
		},
	};
};

function note(form: HTMLFormElement, text: string) {
	const p = document.createElement('p');
	p.className = 'zz-sub needs-server';
	p.setAttribute('role', 'status');
	p.textContent = text;
	form.append(p);
}
