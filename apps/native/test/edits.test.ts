// Which offline form posts become changes (12C): wishlist toggles, team save/assign/delete, goals add/remove.
import { describe, expect, mock, test } from 'bun:test';
import type { Snapshot } from '@gp/core';

// edits.ts imports SvelteKit's navigation, which only exists inside the app.
mock.module('$app/navigation', () => ({ invalidateAll: async () => {} }));
const { changeFor } = await import('../src/lib/edits');

const snap = {
	wishlist: [{ characterId: '1191', wanted: true, planned: true, withWeapon: false }],
	pages: {
		team: {
			saved: [{ id: 7, members: ['a', 'b', 'c'], buddy: null, assignedTo: null, score: 1, version: 3 }],
			bangboo: [],
		},
	},
	own: { versions: {}, goals: [{ id: 5, target: { kind: 'character', id: '1191' }, dueAt: null }] },
} as unknown as Snapshot;
const fd = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.set(k, v);
	return f;
};

describe('changeFor', () => {
	test('wishlist toggles follow the web rules', () => {
		expect(changeFor('/offline/zzz/roster?/wish', fd({ id: '1191', field: 'wanted' }), snap)).toEqual({
			kind: 'wishlist',
			entityId: '1191',
			op: 'put',
			body: { wanted: false, planned: false, withWeapon: false },
		});
		expect(changeFor('/offline/zzz/roster?/wish', fd({ id: '1300', field: 'planned' }), snap)).toMatchObject({
			body: { wanted: true, planned: true },
		});
	});
	test('teams: save needs three agents; assign and delete only for known teams', () => {
		expect(changeFor('?/save', fd({ members: 'a,b' }), snap)).toEqual({ error: 'A team needs three agents' });
		expect(changeFor('?/save', fd({ members: 'a,b,c', assignedTo: 'shiyu:A' }), snap)).toMatchObject({
			kind: 'saved_team',
			op: 'put',
			body: { assignedTo: 'shiyu:A' },
		});
		expect(changeFor('?/assign', fd({ id: '7', assignedTo: 'assault:2' }), snap)).toMatchObject({
			entityId: '7',
			body: { members: ['a', 'b', 'c'], assignedTo: 'assault:2' },
		});
		expect(changeFor('?/delete', fd({ id: '7' }), snap)).toMatchObject({ op: 'delete' });
		expect(changeFor('?/delete', fd({ id: '99' }), snap)).toBeNull();
	});
	test('goals add and remove; other forms are not offline edits', () => {
		expect(changeFor('/offline/zzz/goals?/add', fd({ id: '1191' }), snap)).toMatchObject({
			kind: 'goal',
			op: 'put',
		});
		expect(changeFor('/offline/zzz/goals?/remove', fd({ id: '5' }), snap)).toMatchObject({
			kind: 'goal',
			entityId: '5',
			op: 'delete',
		});
		expect(changeFor('?/income', fd({}), snap)).toBeNull();
		expect(changeFor('/offline/zzz/pulls?/save', fd({ members: 'a,b,c' }), snap)).toBeNull();
	});
});
