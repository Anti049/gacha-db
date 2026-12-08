[← Phase 9 — AI assist](11-phase-9-ai-assist.md) · [Contents](README.md) · [Phase 9C — Knowledge hub: search, guides, activities, news and story →](13-phase-9c-knowledge-hub-search-guides-activities.md)

# Phase 9B — Controlling the daily-automation VM (gacha-dailies)

**On this page:** [9B.1 Who owns what](#9b1-who-owns-what) · [9B.2 Turn off gacha-dailies' web tasks](#9b2-turn-off-gacha-dailies-web-tasks) · [9B.3 Add an HTTP API to the gacha-dailies orchestrator](#9b3-add-an-http-api-to-the-gacha-dailies-orchestrator) · [9B.4 Webhook back to the planner](#9b4-webhook-back-to-the-planner) · [9B.5 Planner side](#9b5-planner-side) · [9B.6 Patch-aware scheduling](#9b6-patch-aware-scheduling) · [9B.7 Farming targets from your goals (optional)](#9b7-farming-targets-from-your-goals-optional) · [9B.8 Inventory capture (experiment)](#9b8-inventory-capture-experiment) · [9B.9 Automation page](#9b9-automation-page) · [9B.10 Safety notes](#9b10-safety-notes) · [Done when](#done-when)

Phase 9B connects the planner to gacha-dailies, your separate project that runs the in-game dailies in a Windows VM (BetterGI, March7thAssistant, ZenlessZoneZero-OneDragon, ok-ww). The planner becomes its control panel: start and stop runs, power the VM, choose tasks and times, and see results next to everything else. It is numbered 9B so the later phase numbers stay as they are; it needs Phases 7 (alerts) and 8 (admin-only access), and nothing after it depends on it.

## 9B.1 Who owns what

Both projects can do HoYoLAB web tasks with genshin.py. Running both would claim twice and keep your cookies in two places, so split the work:

| Task | Owner |
| --- | --- |
| HoYoLAB check-in, code redemption, Mimo, stamina and notes alerts | Planner ([Phase 4](06-phase-4-hoyolab-sidecar.md), [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md)) |
| Roster, Battle Chronicle, gacha log | Planner ([Phase 4](06-phase-4-hoyolab-sidecar.md)) |
| Starting, watching and stopping the Windows VM (libvirt on Unraid or the TrueNAS API) | gacha-dailies orchestrator |
| In-game dailies, monthly pass popups, stamina spending | gacha-dailies VM agent and its four tools |
| Schedules, task toggles, alerts, history display | Planner, sent to gacha-dailies through its API |

## 9B.2 Turn off gacha-dailies' web tasks

In gacha-dailies' config, disable every HoYoLAB job (check-in, codes, Mimo, real-time notes alerts, reminders, monthly reports) and delete its HoYoLAB cookies and stoken from its account file. Run its tests to confirm the in-game jobs still load. From now on the only credential gacha-dailies holds is the token for its own API ([9B.3](#9b3-add-an-http-api-to-the-gacha-dailies-orchestrator)).

## 9B.3 Add an HTTP API to the gacha-dailies orchestrator

The orchestrator is already Python with a scheduler, SQLite run history and a VM controller. Add a FastAPI app to it (it already uses FastAPI for the VM agent) on port 8790, published only on the Docker network the planner uses.

| Method and path | Does |
| --- | --- |
| `GET /status` | VM state, current run (game, step, started at), next scheduled run, backend (`libvirt` or `truenas`) |
| `POST /runs` `{games?: [...], tasks?: {...}}` | Start a run now; all enabled games when `games` is empty. 409 if one is already running |
| `POST /runs/current/stop` | Ask the agent to stop the current tool, then shut the VM down |
| `GET /runs?limit=20` | Run history: per game, result, duration, error text |
| `GET /runs/{id}/screenshots/{name}` | Failure screenshot (PNG) |
| `POST /vm/{start\|stop\|force-stop}` | Power control through the existing libvirt or TrueNAS controller |
| `GET /config` / `PUT /config` | Schedule, per-game enabled flags, per-game task toggles, timeouts, retry count. Validate with pydantic and write back to its config file atomically |
| `POST /pause` `{until}` / `DELETE /pause` | Skip scheduled runs until a time (used for maintenance, 9B.6) |

Authenticate every route with `Authorization: Bearer <DAILIES_TOKEN>` compared in constant time, as the sidecar does ([4.4](06-phase-4-hoyolab-sidecar.md#44-service-skeleton--srcsidecarmainpy)). Keep its existing tests passing and add one test per route with a fake VM controller.

## 9B.4 Webhook back to the planner

The orchestrator posts JSON to the planner worker at `POST /hooks/dailies` for each state change: `run.started`, `game.finished` (game, result, duration), `game.failed` (game, error, screenshot names), `run.finished`, `vm.state`. Sign each body with HMAC-SHA256 using a shared `DAILIES_WEBHOOK_SECRET` in an `X-Signature` header; the worker rejects bad signatures and bodies older than 5 minutes. If the webhook cannot be delivered, the orchestrator keeps the event in its database and retries; the planner also polls `GET /status` every 5 minutes, so a missed webhook only delays the update.

## 9B.5 Planner side

1. Add to `.env`: `DAILIES_URL` (for example `http://gacha-dailies:8790`), `DAILIES_TOKEN`, `DAILIES_WEBHOOK_SECRET`. Add the three to Appendix C as you go.
2. Add tables: `automation_runs` (id, started, finished, result, trigger) and `automation_game_results` (run id, game, result, duration, error, screenshot names); generate and migrate.
3. `apps/worker/src/dailies.ts`: a typed client for 9B.3, the webhook route (verify, store, then `emit()` `dailies.run.finished` / `dailies.game.failed` / `dailies.vm.state`), and a `dailies-poll` job every 5 minutes.
4. Add alerts to the [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) table, sent to admins: in-game run failed (with the screenshot as an image when the alert channel supports it), VM did not start, run still going after its timeout. Add a successful-run summary as an optional alert, off by default.
5. The Today page ([6.4](08-phase-6-web-app.md#64-pages-in-build-order)) gets an “In-game dailies” row per game from the latest run, next to the HoYoLAB check-in row.

## 9B.6 Patch-aware scheduling

The planner already parses maintenance and version update notices ([2.7](04-phase-2-sync-pipeline-and-the-zzz.md#27-source-hoyolab-news-banners-events-announcements)). Add a `dailies-guard` subscriber to the event loop: when a maintenance window is known for a game, call `POST /pause` for that window, and after it ends start a run for that game alone. Game clients need their launcher update after a patch; add an `update` task to each game's tool entry in gacha-dailies (launch the launcher, wait for the update to finish, close it) and run it first on the first run after maintenance. HoYoPlay has no documented command line for updates, so this task either presses the launcher's Update button with the same screen automation the tools use, or uses an open-source launcher such as Starward; test one before writing it; if one cannot be scripted, the run fails clearly and the alert says the game needs updating by hand.

## 9B.7 Farming targets from your goals (optional)

The farming plan ([5.10](07-phase-5-the-engine.md#510-farming-planner)) knows which materials you need. Where a tool's own settings let you choose what to spend stamina on, add an agent endpoint `PUT /tools/{tool}/target` that writes that setting, and have the planner set it before each run from the plan's top item for that game. Three of the four tools keep this in an editable config: March7thAssistant (power\_plan, instance\_type and instance\_names in config.yaml), ZenlessZoneZero-OneDragon (its Battery charge plan) and ok-ww (“Which Tacet Suppression to Farm”); check BetterGI's before writing its mapping. Write one small mapping per tool; leave a tool on its own settings if its format does not allow this.

## 9B.8 Inventory capture (experiment)

Material inventory is the last value you type by hand. As an experiment, add a task that opens the inventory screen and saves screenshots, then run the [Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md) OCR on them in the planner and propose counts for you to confirm on the Goals page, marked `ocr`. Treat this as unproven until it reads correctly for a few days; nothing else depends on it.

## 9B.9 Automation page

Add `/admin/automation` (admin-only, like 8.7):

- VM card: state, backend, start, stop and force-stop buttons, the next scheduled run and any pause.
- Run now: all games or one game.
- Per-game cards: enabled, task toggles from `GET /config`, last result and duration, stamina target from 9B.7.
- Schedule: run time and timeouts, saved with `PUT /config`.
- History: last 20 runs, failures with their screenshots (proxied through the planner so the browser never talks to gacha-dailies directly).

## 9B.10 Safety notes

- The in-game tools break the games' terms of service; this phase changes how you control them, not that risk.
- Anti-VM settings can stop working after an anti-cheat update. The run then fails, the alert says so, and the planner does not retry more than gacha-dailies' own retry setting.
- Screenshots can show your UID; serve them to admins only.

## Done when

- [ ] gacha-dailies holds no HoYoLAB cookies, and check-in happens exactly once a day (from the planner).
- [ ] “Run now” on the Automation page starts the VM, the Today page shows each game's result, and the VM shuts down.
- [ ] Making one tool fail on purpose sends an admin alert with its screenshot.
- [ ] Replaying a maintenance notice pauses the schedule and starts an update-then-run after the window.

---

[← Phase 9 — AI assist](11-phase-9-ai-assist.md) · [Contents](README.md) · [Phase 9C — Knowledge hub: search, guides, activities, news and story →](13-phase-9c-knowledge-hub-search-guides-activities.md)
