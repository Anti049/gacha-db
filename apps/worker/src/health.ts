// The worker's small internal HTTP API (port 8788, Docker network only):
//   GET  /health        → every job with its last status; 503 when something is wrong (Docker's healthcheck
//                         uses it, so Unraid shows the container unhealthy: Phase 13.2)
//   POST /run/:job      → run a job now; needs "authorization: Bearer $WORKER_TOKEN"; ?wait=1 waits for it
//   POST /hooks/dailies → gacha-dailies webhooks, signed with DAILIES_WEBHOOK_SECRET (Phase 9B)
import { type Db, t } from '@gp/db';
import { verifyWebhook } from '@gp/server';
import { desc, like } from 'drizzle-orm';
import { deliver } from './alerts/notifier';
import { CHANNELS } from './alerts/types';
import { handleWebhook } from './dailies';
import type { JobRunner } from './runner';

/** Latest run per job, from the jobs table. */
export function jobStatus(db: Db, runner: JobRunner) {
	const rows = db
		.select()
		.from(t.jobs)
		.where(like(t.jobs.name, 'job:%'))
		.orderBy(desc(t.jobs.id))
		.limit(2000)
		.all();
	return runner.jobs.map((j) => {
		const last = rows.find((r) => r.name === `job:${j.name}`);
		const lastOk = rows.find((r) => r.name === `job:${j.name}` && r.status === 'ok');
		return {
			name: j.name,
			cron: j.cron ?? null,
			running: runner.isRunning(j.name),
			lastStatus: last?.status ?? null,
			lastStartedAt: last?.startedAt ?? null,
			lastFinishedAt: last?.finishedAt ?? null,
			lastOkAt: lastOk?.finishedAt ?? null,
			lastError: last?.status === 'error' ? last.error : null,
		};
	});
}

type JobState = ReturnType<typeof jobStatus>[number];
/** How long the every-minute `timers` job may go without starting before the scheduler counts as stuck. */
export const SCHEDULER_STALL_MS = 10 * 60_000;

/**
 * What is wrong, if anything (13.2): the scheduler stopped (timers hasn't started for 10 minutes, after a
 * 10-minute grace at start-up), or the last nightly backup failed. Empty when healthy. With schedules off
 * (GP_SCHEDULE=off) only the backup is checked.
 */
export function healthProblems(
	jobs: JobState[],
	o: { scheduled: boolean; startedAt: Date; now?: Date },
): string[] {
	const now = (o.now ?? new Date()).getTime();
	const problems: string[] = [];
	const timers = jobs.find((j) => j.name === 'timers');
	if (o.scheduled && timers && now - o.startedAt.getTime() > SCHEDULER_STALL_MS) {
		const last = timers.lastStartedAt ? Date.parse(timers.lastStartedAt) : 0;
		if (now - last > SCHEDULER_STALL_MS) problems.push('Jobs are not running: the scheduler has stalled');
	}
	const backup = jobs.find((j) => j.name === 'backup');
	if (backup?.lastStatus === 'error')
		problems.push(`The last backup failed: ${backup.lastError ?? 'unknown error'}`);
	return problems;
}

/** Constant-time comparison so the token cannot be guessed byte by byte from response times. */
function sameToken(a: string, b: string) {
	const x = new TextEncoder().encode(a);
	const y = new TextEncoder().encode(b);
	if (x.length !== y.length) return false;
	let diff = 0;
	for (let i = 0; i < x.length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}

export function startHealthServer(
	db: Db,
	runner: JobRunner,
	port = Number(process.env.WORKER_PORT ?? 8788),
	scheduled = process.env.GP_SCHEDULE !== 'off',
) {
	const token = process.env.WORKER_TOKEN ?? '';
	const startedAt = new Date();
	return Bun.serve({
		port,
		async fetch(req) {
			const url = new URL(req.url);
			if (req.method === 'GET' && url.pathname === '/health') {
				const jobs = jobStatus(db, runner);
				const problems = healthProblems(jobs, { scheduled, startedAt });
				return Response.json(
					{ ok: !problems.length, problems, jobs },
					{ status: problems.length ? 503 : 200 },
				);
			}
			const m = url.pathname.match(/^\/run\/([\w-]+)$/);
			if (req.method === 'POST' && m?.[1]) {
				// No token configured means the run API is off, not open.
				if (!token) return Response.json({ error: 'WORKER_TOKEN is not set' }, { status: 503 });
				const auth = req.headers.get('authorization') ?? '';
				if (!sameToken(auth, `Bearer ${token}`))
					return Response.json({ error: 'unauthorized' }, { status: 401 });
				const name = m[1];
				if (!runner.find(name)) return Response.json({ error: `unknown job ${name}` }, { status: 404 });
				if (runner.isRunning(name)) return Response.json({ job: name, status: 'busy' }, { status: 409 });
				// Query parameters (other than wait) go to the job, e.g. merge-manual?game=zzz&kind=banners.
				const params = Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'wait'));
				const run = runner.run(name, params);
				if (url.searchParams.get('wait') === '1') return Response.json({ job: name, status: await run });
				return Response.json({ job: name, status: 'started' }, { status: 202 });
			}
			// POST /hooks/dailies — gacha-dailies state changes (Phase 9B.4). Authenticated by an HMAC of the
			// raw body with DAILIES_WEBHOOK_SECRET (not the worker token), and refused when older than 5 minutes.
			if (req.method === 'POST' && url.pathname === '/hooks/dailies') {
				const raw = await req.text();
				if (raw.length > 64_000) return Response.json({ error: 'too large' }, { status: 413 });
				const v = verifyWebhook(
					process.env.DAILIES_WEBHOOK_SECRET ?? '',
					raw,
					req.headers.get('x-signature'),
				);
				if (!v.ok)
					return Response.json({ error: v.reason }, { status: v.reason.includes('not set') ? 503 : 401 });
				handleWebhook(db, v.event);
				if (v.event.type === 'inventory.captured') void runner.run('dailies-inventory');
				return Response.json({ ok: true });
			}
			// POST /test-alert/:profileId — the Settings page's "send test alert" button (Phase 7.8).
			const ta = url.pathname.match(/^\/test-alert\/(\d+)$/);
			if (req.method === 'POST' && ta?.[1]) {
				if (!token || !sameToken(req.headers.get('authorization') ?? '', `Bearer ${token}`))
					return Response.json({ error: 'unauthorized' }, { status: 401 });
				const profileId = Number(ta[1]);
				const alert = {
					type: 'code.new' as const,
					subject: 'test',
					title: 'Test alert from Gacha Planner',
					body: 'If you can read this, this channel works.',
					at: new Date().toISOString(),
				};
				// Every configured channel, ignoring the rules and the dedupe.
				return Response.json({
					sent: await deliver(db, { profileId, status: 'test', alert }, { channels: CHANNELS }),
				});
			}
			return new Response('not found', { status: 404 });
		},
	});
}
