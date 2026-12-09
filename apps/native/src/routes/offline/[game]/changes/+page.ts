// Offline changes (12C.4): those the server could not apply (Retry or Discard), and the conflicts from the
// last Update, with how each was resolved.
import { rejectedChanges } from '@gp/offline';
import { getStore } from '#lib/edits.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent }) => {
	const { snapshot } = await parent();
	const names = new Map([...snapshot.characters, ...snapshot.weapons].map((x) => [x.id, x.name]));
	return { rejected: await rejectedChanges(await getStore()), names: Object.fromEntries(names) };
};
