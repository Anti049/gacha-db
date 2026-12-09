// /admin/data on its own goes to the first game's agents.
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => redirect(307, '/admin/data/zzz/characters');
