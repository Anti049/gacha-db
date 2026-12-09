// Offline search (12B.7): a simple in-memory index over names and kit text in the stored copy.
import { searchCopy } from '#lib/search.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent, url }) => {
	const { snapshot } = await parent();
	const q = url.searchParams.get('q') ?? '';
	return { q, hits: searchCopy(snapshot, q) };
};
