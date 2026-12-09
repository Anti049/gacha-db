// Fills the materials table (where each material drops, Battery per run, drops per run) from the wiki
// catalog's "Obtain" lines. Costs and drop counts are estimates (as of 3.4) that a user can edit; rows a
// user edited (confidence 'user') are never overwritten.
import { type Db, t } from '@gp/db';
import { and, eq } from 'drizzle-orm';

/** Activity → Battery per run and average drops of its main material. Matched by the start of the Obtain line. */
export const ACTIVITY_ESTIMATES: {
	match: RegExp;
	activity: string;
	batteryPerRun: number;
	dropsPerRun: number;
}[] = [
	{
		match: /^Combat Simulation|^Agent Promotion|Certification/i,
		activity: 'Combat Simulation',
		batteryPerRun: 20,
		dropsPerRun: 2,
	},
	{ match: /^Routine Cleanup/i, activity: 'Routine Cleanup', batteryPerRun: 60, dropsPerRun: 6 },
	{ match: /^Expert Challenge/i, activity: 'Expert Challenge', batteryPerRun: 40, dropsPerRun: 2 },
	{ match: /^Notorious Hunt/i, activity: 'Notorious Hunt', batteryPerRun: 60, dropsPerRun: 1 },
];

export function fillMaterials(db: Db, game = 'zzz') {
	let n = 0;
	for (const item of db
		.select()
		.from(t.catalog)
		.where(and(eq(t.catalog.game, game), eq(t.catalog.kind, 'material')))
		.all()) {
		const obtain = ((item.data as { obtain?: string[] }).obtain ?? [])[0] ?? '';
		const est = ACTIVITY_ESTIMATES.find((a) => a.match.test(obtain));
		if (!est) continue;
		const existing = db
			.select()
			.from(t.materials)
			.where(and(eq(t.materials.game, game), eq(t.materials.name, item.name)))
			.get();
		if (existing?.confidence === 'user') continue;
		const row = {
			game,
			name: item.name,
			activity: est.activity,
			batteryPerRun: est.batteryPerRun,
			dropsPerRun: est.dropsPerRun,
			confidence: 'estimate',
			updatedAt: new Date().toISOString(),
		};
		db.insert(t.materials)
			.values(row)
			.onConflictDoUpdate({ target: [t.materials.game, t.materials.name], set: row })
			.run();
		n++;
	}
	return n;
}
