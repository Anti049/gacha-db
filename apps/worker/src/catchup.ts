// Startup catch-up: a job whose scheduled run was missed while the worker was down (e.g. an Unraid reboot)
// runs once now. A job that has never succeeded counts as missed, so a fresh install fills itself.
import { type Db, t } from '@gp/db';
import { Cron } from 'croner';
import { and, desc, eq } from 'drizzle-orm';
import type { Job } from './jobs';

/** Names of jobs that missed at least one scheduled run since their last success. */
export function missedJobs(db: Db, jobs: Job[], now = new Date()): string[] {
	const missed: string[] = [];
	for (const job of jobs) {
		if (!job.cron || job.name === 'timers') continue; // timers runs every minute anyway
		const last = db
			.select({ at: t.jobs.finishedAt })
			.from(t.jobs)
			.where(and(eq(t.jobs.name, `job:${job.name}`), eq(t.jobs.status, 'ok')))
			.orderBy(desc(t.jobs.id))
			.get();
		if (!last?.at) {
			missed.push(job.name);
			continue;
		}
		const next = new Cron(job.cron, {
			paused: true,
			...((job.timezone ?? process.env.TZ) ? { timezone: job.timezone ?? process.env.TZ } : {}),
		}).nextRun(new Date(last.at));
		if (next && next < now) missed.push(job.name);
	}
	return missed;
}
