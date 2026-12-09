// Runs jobs by name: never two copies of one job at once, every run recorded in the jobs table as
// `job:<name>` (the health endpoint and startup catch-up read those rows).
import type { Db } from '@gp/db';
import type { Job } from './jobs';
import { log, logError } from './log';
import { finishJob, startJob } from './store';

export class JobRunner {
	private running = new Set<string>();
	constructor(
		private db: Db,
		public jobs: Job[],
	) {}

	isRunning = (name: string) => this.running.has(name);
	find = (name: string) => this.jobs.find((j) => j.name === name);

	/** Runs a job now. Returns 'busy' if it is already running, 'unknown' for a bad name. */
	async run(name: string, params?: Record<string, string>): Promise<'ok' | 'error' | 'busy' | 'unknown'> {
		const job = this.find(name);
		if (!job) return 'unknown';
		if (this.running.has(name)) return 'busy';
		this.running.add(name);
		const id = startJob(this.db, `job:${name}`);
		const started = Date.now();
		try {
			const result = await job.run(this.db, params);
			finishJob(this.db, id, result);
			// The timers job runs every minute; only log it when it fired something.
			if (name !== 'timers' || (result as { fired?: unknown[] })?.fired?.length)
				log({ job: name, ms: Date.now() - started, result });
			return 'ok';
		} catch (e) {
			finishJob(this.db, id, undefined, e);
			logError(`job:${name}`, e);
			return 'error';
		} finally {
			this.running.delete(name);
		}
	}
}
