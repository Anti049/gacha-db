[← Phase 2 — Sync pipeline and the ZZZ adapters](04-phase-2-sync-pipeline-and-the-zzz.md) · [Contents](README.md) · [Phase 4 — HoYoLAB sidecar (sign-in, roster, check-in, codes) →](06-phase-4-hoyolab-sidecar.md)

# Phase 3 — Worker and scheduler

**On this page:** [3.1 Job schedule](#31-job-schedule) · [3.2 Install the scheduler](#32-install-the-scheduler) · [3.3 `apps/worker/src/main.ts`](#33-appsworkersrcmaints) · [3.4 Run jobs on demand](#34-run-jobs-on-demand) · [3.5 Event loop](#35-event-loop) · [3.6 Startup catch-up](#36-startup-catch-up) · [3.7 Logging](#37-logging) · [Done when](#done-when)

Phase 3 turns the one-off `sync` command into a long-running worker that runs every job on its own schedule, never runs a job twice at once, survives restarts and reports its health.

## 3.1 Job schedule

| Job | Cadence (cron, local `TZ`) | What it does |
| --- | --- | --- |
| `news` | `*/15 * * * *` | HoYoLAB notices and events → banners, announcements, events |
| `codes` | `5 * * * *` | Code lists → `code.new`, triggers auto-redeem |
| `notes` | `*/30 * * * *` | Real-time notes per account (Battery, Engagement, Ridu Weekly) via sidecar |
| `roster` | `10 */6 * * *` | Roster, Mindscapes, W-Engines and discs per account via sidecar |
| `meta` | `20 */6 * * *` | zzz-build tiers, teams, Shiyu and Deadly Assault usage |
| `endgame` | `30 */6 * * *` | Your own Shiyu and Deadly Assault results via sidecar |
| `static` | `0 4 * * *` | Enka store, HoYoWiki list (details only when changed), builds and materials |
| `checkin` | per profile, default `7 0 * * *` in server time | HoYoLAB daily check-in for every linked game ([Phase 4](06-phase-4-hoyolab-sidecar.md)) |
| `timers` | `* * * * *` | Emits `banner.live`, `banner.ending`, `event.ending` as times pass |
| `ocr` | after `news` emits `event.new` with an image | Reward-box OCR ([2.10](04-phase-2-sync-pipeline-and-the-zzz.md#210-ocr-for-reward-images)) |
| `rules` | after `static` emits `character.new` | AI rule extraction proposals ([Phase 9](11-phase-9-ai-assist.md)) |
| `digest` | `0 18 * * 0` | Weekly email digest ([Phase 7](09-phase-7-notifications-and-the-weekly-digest.md)) |
| `backup` | `0 3 * * *` | SQLite online backup to `DATA_DIR/backups`, keep 14 |
| `prune` | `0 5 * * 1` | Drop snapshots older than 90 days unless they are the latest per source |

Register only the jobs whose code exists. In this phase that is `news`, `codes`, `meta`, `static`, `timers`, `ocr`, `backup` and `prune`. [Phase 4](06-phase-4-hoyolab-sidecar.md) adds `notes`, `roster`, `endgame` and `checkin` (they call the sidecar), [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) adds `digest`, and [Phase 9](11-phase-9-ai-assist.md) adds `rules`. Each of those phases tells you to add its row to `jobs.ts`.

Check-in time is a setting; jitter each run by 0–10 minutes so the request does not land at the same second every day.

## 3.2 Install the scheduler

```bash
cd apps/worker
bun add croner
```

Croner runs cron expressions in-process, supports time zones and has `protect` to skip a run while the previous one is still going.

## 3.3 `apps/worker/src/main.ts`

```ts
// Worker entry point. Runs migrations, registers every job, then stays alive.
// The worker writes synced data; the web app (Phase 6) writes only user-owned rows. WAL + busy_timeout lets both share the file.
import { Cron } from 'croner';
import { migrateDb } from '@gp/db/migrate';
import { jobs } from './jobs';
import { startEventLoop } from './events';
import { startHealthServer } from './health';

await migrateDb();

for (const job of jobs) {
	new Cron(job.cron, { name: job.name, timezone: process.env.TZ, protect: true, catch: (e) => console.error(job.name, e) },
		async () => {
			const started = Date.now();
			await job.run();
			console.log(JSON.stringify({ job: job.name, ms: Date.now() - started }));
		});
}

startEventLoop(); // drains domain_events every 5 s into notifier, engine refresh and AI queue
startHealthServer(8788); // GET /health → 200 with last run per job, used by Docker
console.log('worker up');
```

## 3.4 Run jobs on demand

The web app's “Sync now” buttons and Settings → Data sources need to trigger jobs. Give the worker a tiny internal HTTP API on port 8788 (`POST /run/:job`), reachable only inside the Docker network. Use `Bun.serve` and a shared token from `.env` (`WORKER_TOKEN`) so nothing else on the LAN can call it.

## 3.5 Event loop

`startEventLoop` reads unprocessed `domain_events` in id order, hands each to every subscriber, then sets `processed_at`. Subscribers are plain functions: `notifier` ([Phase 7](09-phase-7-notifications-and-the-weekly-digest.md)), `engine.refresh` (recomputes team lists and plans when roster, banners or meta change) and `ai.queue` ([Phase 9](11-phase-9-ai-assist.md)). A subscriber that throws leaves the event unprocessed and retries it next tick, up to 5 attempts, then logs it as dead.

In this phase the subscriber list holds one logger that prints each event, so you can watch `sync` produce them. [Phase 5](07-phase-5-the-engine.md) adds `engine.refresh`, [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) adds `notifier` and [Phase 9](11-phase-9-ai-assist.md) adds `ai.queue`, each in its own step.

## 3.6 Startup catch-up

On start, for each job compare its last successful run (from `jobs`) with its schedule. If one or more runs were missed while the container was down, run it once now. This keeps alerts and check-in correct after an Unraid reboot.

## 3.7 Logging

Log one JSON line per job run and per error to stdout; Docker and Unraid keep it. Never log cookies, tokens, passwords or full HoYoLAB responses. Add a `redact()` helper that masks any key named `cookie`, `token`, `ltoken`, `stoken`, `authkey` or `password` and use it in every log call that prints an object.

## Done when

- [ ] `bun run --filter '@gp/worker' dev` starts, migrates and logs each job on schedule.
- [ ] `curl -X POST -H "authorization: Bearer $WORKER_TOKEN" localhost:8788/run/news` runs the news job immediately.
- [ ] Stopping the worker for an hour, then starting it, triggers one catch-up run per missed job.
- [ ] `GET localhost:8788/health` lists every job with its last status.

---

[← Phase 2 — Sync pipeline and the ZZZ adapters](04-phase-2-sync-pipeline-and-the-zzz.md) · [Contents](README.md) · [Phase 4 — HoYoLAB sidecar (sign-in, roster, check-in, codes) →](06-phase-4-hoyolab-sidecar.md)
