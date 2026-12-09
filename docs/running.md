# Running it: backups, monitoring, patch days

Once it's installed (docs/deploy.md), the app keeps itself up to date. This page covers recovering from a bad
day, knowing when something broke, and a short check after each game patch.

Commands below run the worker's CLI. On Unraid, run them in a one-off worker container from the folder with
`compose.yml`, e.g. `docker compose run --rm worker bun apps/worker/src/cli.ts backup`. On a development
machine, from the repo root: `bun apps/worker/src/cli.ts backup`.

## Backups

- Every night at 03:00 the worker writes a consistent copy of the database to `backups/` in the data folder
  (`planner-<date>.sqlite`, safe while everything is running) and keeps the newest 14. `cli.ts backup`
  makes one now.
- **Also back up `.env`**, kept apart from the database copies (on Unraid, the Appdata Backup plugin). The
  HoYoLAB sign-ins and alert channels in the database are sealed with `APP_SECRET`: a database without its
  `.env` can't use them.
- Settings → Data sources shows the database size and when the last backup was made. A failed backup turns
  the worker unhealthy (see Monitoring).

### Restore

1. Stop the stack: `docker compose stop` (or stop the containers in Unraid).
2. `docker compose run --rm worker bun apps/worker/src/cli.ts restore /data/backups/planner-<date>.sqlite`
3. Start the stack again. The worker runs any newer migrations and catches up the jobs it missed.

`restore` checks the file first (SQLite's integrity check, and that it is a planner database), refuses while
the worker still answers (pass `--force` if you are sure it is stopped), keeps the database it replaces as
`backups/before-restore-<time>.sqlite`, and removes the old `-wal`/`-shm` files so they can't be replayed
onto the restored copy.

Test a restore once after installing, then once a quarter.

### Moving your data to another install

Settings → **Export backup** downloads what you entered for a profile (roster, wishlist, pulls, goals,
inventory, saved teams, alert choices, settings) as one JSON file; **Import backup** on the other install
merges it into a profile there. Sign-ins and alert channels are never exported (link them again there), and
synced game data isn't either: the new install syncs it.

## Monitoring

| Signal | Where you see it |
| --- | --- |
| A source failing for 24 hours | "Data source down" alert (email by default; Settings → Alerts), Settings → Data sources |
| A source's format changing | The nightly live check opens a GitHub issue |
| Jobs not running, or the last backup failed | The worker's health check turns the container **unhealthy** in Unraid, and Settings → Data sources says why |
| HoYoLAB sign-in expired | "Sign in to HoYoLAB again" alert |
| Check-in failed | "Check-in failed" alert |
| Disk use | Raw source responses older than 90 days are pruned weekly (the newest per source stays); Settings shows the database size |

The worker counts as unhealthy when its every-minute timer hasn't run for 10 minutes (after a 10-minute
grace at start-up), or when the last backup failed. `GET http://worker:8788/health` answers 503 with the
problems listed; with `GP_SCHEDULE=off` only the backup is checked.

Optionally, point Uptime Kuma at the web address and, from inside the Docker network, at
`http://worker:8788/health`.

## When a source breaks

1. Read the error in Settings → Data sources.
2. Save the source's new response as a fixture under `packages/adapters/zzz/test/fixtures/`, and update the
   parser until the fixture test passes. Keep the old fixture's test too if the old format can still appear.
3. Re-read what was stored while it was broken, with the fixed parser:
   `cli.ts renormalise <source>` (e.g. `zzz-build`, `enka-store`, `hoyo-codes`, `ennead`). `--at 2026-12-01`
   uses what was stored by that date. Sources without a re-read step (HoYoLAB news, OCR) say so; they
   simply catch up on their next run.
4. Release a patch version (see Versions below).

Meanwhile the last good data stays in place with its age shown, and the admin inbox lists what is missing:
fallbacks you enter there retire by themselves once the source works again. The "A data source broke" issue
template has these steps as a checklist.

## Synergy rules

Team scores come from roles, tiers and Additional Abilities, plus three kinds of synergy evidence:

- **Usage pairs (automatic).** From the latest endgame usage, each pair of agents gets a strength: the
  share of one agent's teams that include the other (e.g. "Velina is in 95% of Remielle teams"). Up to 10
  points per team, refreshed with every usage sync.
- **Rules from kits (AI).** `cli.ts job rules` (daily at 05:20) reads each kit and proposes rules.
- **Rules from guides (you).** Admin → *Import a synergy list*: pick the agent, paste its guide section
  (one bullet per group; links or plain names both work). The first group becomes 12-point proposals, then
  9, 6, 4 and 3. Only the names and groups are kept, never the guide's text.

AI and guide rules wait in Team Builder → Rule review until you approve them (you can edit the points).

## Patch day (about 10 minutes)

Open a **Patch day** issue from the repository's issue templates and tick it off: banners with start times,
new agents complete, rule proposals reviewed, tiers refreshed after the first endgame reset, livestream codes
redeemed, wanted-agent alerts received, beta data switched off for the live version.

## Dependency and genshin.py upgrades

Dependabot opens weekly pull requests (Bun packages, the two Python services, GitHub Actions, Docker base
images). Merge them when CI is green. For genshin.py: read its changelog, bump the pin in
`services/hoyo-sidecar/pyproject.toml` (`uv lock`), run the sidecar tests and the live script against your own
account, then release. If HoYoLAB changes an endpoint before genshin.py catches up, the affected jobs fail
with clear codes and everything else keeps working.

## Versions

Add a line under `## Unreleased` in `CHANGELOG.md` with each user-visible change. To release, rename that
heading to `## vX.Y.Z (date)` (minor version for features, patch for fixes), commit, and push the tag
`vX.Y.Z`. The release workflow builds the images and apps and publishes the release notes from that section.
