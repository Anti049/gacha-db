// Offline Agents: the roster cards from the stored copy (filters live in the URL, as online).
import { rosterView } from '@gp/ui/data';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent }) => rosterView((await parent()).reader);
