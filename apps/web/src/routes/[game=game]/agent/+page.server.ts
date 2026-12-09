// /agent with no id: the newest agent. The path is built from the request URL, so it works with and
// without per-game subdomains.
import { getDb, t } from '@gp/db';
import { redirect } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const c = getDb()
		.select({ id: t.characters.id })
		.from(t.characters)
		.where(eq(t.characters.game, params.game))
		.orderBy(desc(t.characters.id))
		.get();
	const here = url.pathname.replace(/\/$/, '');
	redirect(307, c ? `${here}/${c.id}` : here.replace(/\/agent$/, '/roster'));
};
