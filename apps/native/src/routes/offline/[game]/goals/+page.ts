// Offline goals (12C): the copy's goals with their agent or W-Engine names. Adding and removing goals is
// queued and sent on the next Update; setting levels and due dates needs the live app.
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent }) => {
	const { snapshot, pending } = await parent();
	const names = new Map([...snapshot.characters, ...snapshot.weapons].map((x) => [x.id, x.name]));
	return {
		goals: (snapshot.own?.goals ?? []).map((g) => ({
			...g,
			name: names.get(g.target.id) ?? g.target.id,
			unsent: pending.has(`goal:${g.id}`),
		})),
		agents: snapshot.characters
			.map((c) => ({ id: c.id, name: c.name }))
			.sort((a, b) => a.name.localeCompare(b.name)),
	};
};
