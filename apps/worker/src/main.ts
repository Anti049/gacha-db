// Worker entry point. Runs migrations, registers every job, catches up on missed runs, then stays alive.
// The worker writes synced data; the web app (Phase 6) writes only user-owned rows. WAL + busy_timeout
// lets both share the file.
import { getDb } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { dailiesConfigured } from '@gp/server';
import { Cron } from 'croner';
import { publishDiscovery } from './alerts/mqtt';
import { notifier } from './alerts/notifier';
import { missedJobs } from './catchup';
import { guardVersion } from './dailies';
import { ENGINE_TRIGGERS } from './engine-refresh';
import { startEventLoop, subscribers } from './events';
import { startHealthServer } from './health';
import { jobs } from './jobs';
import { log, logError } from './log';
import { JobRunner } from './runner';

const db = getDb();
migrateDb(db);
const runner = new JobRunner(db, jobs);
/**
 * GP_SCHEDULE=off: no cron schedules and no catch-up, only the run API and the event loop. For the end-to-end
 * tests (which must never reach the real sources) and for running jobs by hand while developing.
 */
const scheduled = process.env.GP_SCHEDULE !== 'off';

for (const job of jobs) {
	if (!job.cron || !scheduled) continue;
	// protect: skip a tick while the previous run is still going.
	new Cron(
		job.cron,
		// Each job's own zone (check-in uses server time), else TZ.
		{
			name: job.name,
			protect: true,
			...((job.timezone ?? process.env.TZ) ? { timezone: job.timezone ?? process.env.TZ } : {}),
		},
		async () => {
			await runner.run(job.name);
		},
	);
}

// "ocr" has no schedule of its own: new events from the news job trigger it.
subscribers.push({
	name: 'ocr-trigger',
	handle: (e) => {
		if (e.type === 'event.new' && !runner.isRunning('ocr')) void runner.run('ocr');
	},
});

// engine.refresh: recompute when roster, banners, meta, characters, rules, pulls or the wishlist change.
// Many events arrive together after a sync, so they only mark the engine stale; one refresh follows.
let engineStale = false;
subscribers.push({
	name: 'engine.refresh',
	handle: (e) => {
		if (ENGINE_TRIGGERS.has(e.type)) engineStale = true;
	},
});
setInterval(() => {
	if (!engineStale || runner.isRunning('engine')) return;
	engineStale = false;
	void runner.run('engine');
}, 10_000);

// ai.queue (Phase 9): new or changed kits mark the rules job due (it skips unchanged kits itself);
// a version update writes each profile's patch impact. Both are no-ops while AI is off.
let rulesDue = false;
subscribers.push({
	name: 'ai.queue',
	handle: (e) => {
		if (e.type === 'character.new' || e.type === 'character.kit') rulesDue = true;
		if (e.type === 'version.update' && e.payload.version)
			void runner.run('patch', { version: String(e.payload.version) });
	},
});
setInterval(() => {
	if (!rulesDue || runner.isRunning('rules')) return;
	rulesDue = false;
	void runner.run('rules');
	// Phase 9C: new or changed kits also get guide drafts and investment-value proposals (no-ops when AI is off).
	if (!runner.isRunning('guides-ai')) void runner.run('guides-ai');
}, 30_000);

// dailies-guard (Phase 9B.6): a version update pauses gacha-dailies over the maintenance window; the poll
// job starts an update-then-run for that game once the window has passed.
subscribers.push({
	name: 'dailies-guard',
	handle: async (e) => {
		if (e.type !== 'version.update' || !dailiesConfigured()) return;
		// Never hold up the event queue (alerts) because the VM host is unreachable: log and move on.
		await guardVersion(db, e.payload as { game?: string; version?: string; updateAt?: string }).catch((err) =>
			logError('dailies-guard', err),
		);
	},
});

// Phase 7: alerts on Discord, email, push and Home Assistant.
subscribers.push(notifier(db));
publishDiscovery(db);

startEventLoop(db); // drains domain_events every 5 s
const server = startHealthServer(db, runner);
log({ msg: 'worker up', port: server.port, jobs: jobs.map((j) => j.name) });

// Catch up one job at a time, after the server is listening so health checks pass meanwhile.
const missed = scheduled ? missedJobs(db, jobs) : [];
if (missed.length) log({ msg: 'catch-up', jobs: missed });
for (const name of missed) await runner.run(name);
