# gacha-dailies ↔ Gacha Planner contract (Phase 9B)

The planner controls gacha-dailies, the Windows VM that runs the in-game dailies, through this API. The
orchestrator also sends webhooks back to the planner. A reference implementation lives in
[`services/dailies-api`](../services/dailies-api): FastAPI routes, a signed webhook sender with an outbox,
and a stand-in orchestrator for development.

## Who owns what

| Task | Owner |
| --- | --- |
| HoYoLAB check-in, codes, Mimo, notes alerts, roster, Battle Chronicle, gacha log | Planner |
| Starting, watching and stopping the VM (libvirt or TrueNAS) | gacha-dailies |
| In-game dailies, monthly pass popups, stamina spending | gacha-dailies (its four tools) |
| Schedule, task toggles, alerts, history | Planner, written to gacha-dailies through this API |

In gacha-dailies, turn off every HoYoLAB job and delete its HoYoLAB cookies. Afterwards the only credential
it holds is `DAILIES_TOKEN`.

## API (port 8790, on the planner's Docker network only)

Every route needs `Authorization: Bearer <DAILIES_TOKEN>`, and the token is compared in constant time. JSON
fields are camelCase, and times are ISO 8601 in UTC.

| Method and path | Body / query | Answer |
| --- | --- | --- |
| `GET /status` | — | `{vm, backend, current: {id, game, step, startedAt} \| null, nextRun, pausedUntil}` |
| `POST /runs` | `{games?: ["zzz"…], tasks?: {update: true}, trigger?}` | `202 {id}`. An empty `games` runs every enabled game. Returns `409` while a run is going |
| `POST /runs/current/stop` | — | `204`. The current tool stops and the VM shuts down. Returns `409` when nothing is running |
| `GET /runs?limit=20` | — | `[{id, startedAt, finishedAt, result, trigger, error, games: [{game, result, durationS, error, screenshots}]}]` |
| `GET /runs/{id}/screenshots/{name}.png` | — | PNG. Names match `[\w.-]+` |
| `POST /vm/{start\|stop\|force-stop}` | — | `{vm}` |
| `GET /config` / `PUT /config` | `{runAt: "HH:MM", retries: 0–5, games: {id: {enabled, tasks: {task: bool}, timeoutMin: 5–240}}}` | The saved config. The file is written atomically |
| `POST /pause` / `DELETE /pause` | `{until}` | Scheduled runs are skipped until that time |
| `PUT /tools/{tool}/target` | `{game, activity, material, runs}` | `204`. Returns `404` when the tool has no stamina-target mapping |

Run results are `running`, `ok`, `partial`, `failed` or `stopped`. Game results are `ok`, `failed`,
`skipped` or `running`. When the VM never came up, the run's `error` must mention "VM", which makes the
planner send its "VM did not start" alert instead of a run summary.

## Webhooks to the planner

The orchestrator sends `POST {planner worker}/hooks/dailies`, for example `http://planner-worker:8788/hooks/dailies`.

- The body is JSON with `type` and `at` (ISO, UTC), plus fields that depend on the type:

  | `type` | Extra fields |
  | --- | --- |
  | `run.started` | `runId`, `trigger` |
  | `game.finished` | `runId`, `game`, `result`, `durationS` |
  | `game.failed` | `runId`, `game`, `error`, `screenshots` |
  | `run.finished` | `runId`, `result`, `error?` |
  | `vm.state` | `vm` |
  | `inventory.captured` | `runId`, `game`, `screenshots` (the 9B.8 experiment) |

- The `X-Signature` header is `sha256=<hex HMAC-SHA256 of the raw body with DAILIES_WEBHOOK_SECRET>`.
- The planner refuses a body whose `at` is more than 5 minutes off its own clock. When retrying, send it
  again with a fresh `at` and signature.
- An event that cannot be delivered stays in the outbox and is retried in order. The planner also polls
  `/status` and `/runs` every 5 minutes, so a lost event only delays an update. It never duplicates an
  alert, because the planner sends each failure and finish once.

## Patch days

When the planner learns of a version update, it calls `POST /pause` until the maintenance window ends. The
window starts at the update time and lasts as long as the notice says, or 5 hours by default. After the
window it starts `POST /runs {games: [game], tasks: {update: true}, trigger: "after-maintenance"}`. The
`update` task opens the game's launcher, waits for the update and closes it, before the dailies.

HoYoPlay has no documented command line for updating. Either press its Update button with the tools' own
screen automation, or use an open-source launcher such as Starward. If neither can be scripted, fail the
game with an error that says it needs updating by hand.

## Stamina targets

Before a run the planner starts, and each morning at 03:35, the planner calls `PUT /tools/{tool}/target`.
The target is the top activity in the farming plan of the profile in `DAILIES_PROFILE_ID`, or of the first
admin's profile. Each tool's mapping writes the target into that tool's own config:

- ZenlessZoneZero-OneDragon: its Battery charge plan.
- March7thAssistant: `power_plan`, `instance_type` and `instance_names` in config.yaml.
- ok-ww: "Which Tacet Suppression to Farm".
- BetterGI: check its config format first, and leave it out if the format does not allow this.
