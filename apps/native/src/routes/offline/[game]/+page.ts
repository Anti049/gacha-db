// Offline Dashboard: the shared view over the stored copy.
import { dashboardView } from '@gp/ui/data';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent, url }) => {
	const { reader } = await parent();
	return {
		v: await dashboardView(reader, url.searchParams.get('pool') === 'projected' ? 'projected' : 'owned'),
	};
};
