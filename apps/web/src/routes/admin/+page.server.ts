// Admin inbox (Phase 8.10): what needs a human. Open data gaps, sources that keep failing, and recent edits.
import { getDb, t } from '@gp/db';
import { desc, eq, gt, isNull, ne, or } from 'drizzle-orm';
import { isManualKind } from '#lib/server/admin.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const db = getDb();
	const gaps = db
		.select()
		.from(t.dataGaps)
		.where(isNull(t.dataGaps.resolvedAt))
		.orderBy(desc(t.dataGaps.detectedAt))
		.all();
	const sources = db
		.select()
		.from(t.sourceHealth)
		.where(or(ne(t.sourceHealth.status, 'ok'), gt(t.sourceHealth.failures, 0)))
		.all();
	const edits = db
		.select({ a: t.auditLog, user: t.users.name })
		.from(t.auditLog)
		.leftJoin(t.users, eq(t.users.id, t.auditLog.userId))
		.orderBy(desc(t.auditLog.at))
		.limit(30)
		.all();
	return {
		title: 'Admin inbox',
		// A gap on a kind the admin can enter by hand links straight to that record's form.
		gaps: gaps.map((g) => ({
			...g,
			fix: isManualKind(g.kind)
				? `/admin/data/${g.game}/${g.kind}/${g.entityId ? encodeURIComponent(g.entityId) : 'new'}`
				: null,
		})),
		sources,
		edits: edits.map((e) => ({ ...e.a, user: e.user ?? 'worker' })),
	};
};
