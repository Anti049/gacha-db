// Offline agent page: kit, builds and teams from the stored copy (the knowledge-hub tabs need the server).
import { agentView } from '@gp/ui/data';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent, params }) => {
	const v = await agentView((await parent()).reader, params.id);
	if (!v) error(404, 'No such agent in the stored copy');
	return { v };
};
