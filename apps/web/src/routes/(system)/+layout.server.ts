// The system shell's data: how many admin items need attention (the red count beside "Admin & data fixes").
import { getDb, t } from '@gp/db';
import { isNull, ne } from 'drizzle-orm';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	if (locals.user?.role !== 'admin') return { adminCount: 0 };
	const db = getDb();
	const gaps = db
		.select({ k: t.dataGaps.key })
		.from(t.dataGaps)
		.where(isNull(t.dataGaps.resolvedAt))
		.all().length;
	const failing = db
		.select({ s: t.sourceHealth.source })
		.from(t.sourceHealth)
		.where(ne(t.sourceHealth.status, 'ok'))
		.all().length;
	return { adminCount: gaps + failing };
};
