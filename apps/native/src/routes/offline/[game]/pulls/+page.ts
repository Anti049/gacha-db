// Offline Pulls & Resources: the page data the server stored with the copy (its default target). The odds and
// the simulator run in the page itself, so they work offline; pity overrides and toggles need the server.

import type PullsPage from '@gp/ui/pages/PullsPage.svelte';
import type { ComponentProps } from 'svelte';
import type { PageLoad } from './$types';

type Props = Omit<ComponentProps<typeof PullsPage>, 'base' | 'query' | 'meta' | 'enhance'>;

export const load: PageLoad = async ({ parent }) => {
	const { snapshot } = await parent();
	return { pulls: (snapshot.pages?.pulls ?? null) as Props | null };
};
