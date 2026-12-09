// Offline Team Builder: scores, swaps and odds work from the stored copy; saving, assigning and deleting
// teams are queued as offline changes (12C) and sent on the next Update.
import { teamView } from '@gp/ui/data';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent, url }) => {
	const { reader, snapshot } = await parent();
	const pool = url.searchParams.get('pool') === 'projected' ? 'projected' : 'owned';
	return {
		v: await teamView(reader, pool),
		saved: (snapshot.pages?.team?.saved ?? []) as never[],
		unsent: [...(await parent()).pending].filter((k) => k.startsWith('saved_team:')).length,
		bangboo: snapshot.pages?.team?.bangboo ?? [],
		initial: (url.searchParams.get('ids') ?? '').split(',').filter(Boolean),
	};
};
