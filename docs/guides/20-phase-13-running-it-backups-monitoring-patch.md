[← Phase 12C — Offline edits (queued)](19-phase-12c-offline-edits.md) · [Contents](README.md) · [Appendix A — Features to sections →](21-appendix-a-features-to-sections.md)

# Phase 13 — Running it: backups, monitoring, patch days

**On this page:** [13.1 Backups and restore](#131-backups-and-restore) · [13.2 Monitoring](#132-monitoring) · [13.3 When a source breaks](#133-when-a-source-breaks) · [13.4 Patch-day routine (about 10 minutes)](#134-patch-day-routine-about-10-minutes) · [13.5 Dependency and genshin.py upgrades](#135-dependency-and-genshinpy-upgrades) · [13.6 Changelog and versions](#136-changelog-and-versions) · [Done when](#done-when)

Phase 13 is what keeps the app correct with no manual data entry: knowing when a source breaks, recovering from bad days, and a short routine for each game patch that mostly checks the automation did its job.

## 13.1 Backups and restore

- The `backup` job ([Phase 3](05-phase-3-worker-and-scheduler.md)) writes a consistent copy with SQLite's online backup (`db.$client.exec("VACUUM INTO '…/backups/planner-YYYYMMDD.sqlite'")`) and keeps 14 days. Include `.env` in your Unraid appdata backup (for example the Appdata Backup plugin), stored separately from the database copies, because the sealed cookies need `APP_SECRET`.
- **Restore:** stop the stack, copy the chosen backup over `planner.sqlite` (delete the `-wal` and `-shm` files), start the stack. The worker re-runs any missing migrations and catches up missed jobs ([3.6](05-phase-3-worker-and-scheduler.md#36-startup-catch-up)).
- Test a restore once after [Phase 12](17-phase-12-containers-ci-releases-and-unraid.md), then once per quarter.

**Export and import.** Add a Settings button that downloads your user-owned data (profiles, wishlist, goals, inventory, saved teams, rules you approved, settings without secrets) as one JSON file, and an import that merges it into another install. Synced game data is not exported: a new install re-syncs it.

## 13.2 Monitoring

| Signal | Where you see it |
| --- | --- |
| A source failing for 24 h | `source.down` alert ([Phase 7](09-phase-7-notifications-and-the-weekly-digest.md)), Settings → Data sources |
| A source's shape changing | Nightly live check issue in GitHub ([Phase 11](16-phase-11-testing.md)) |
| Jobs not running | Worker health check marks the container unhealthy in Unraid |
| HoYoLAB session expired | `account.reauth` alert |
| Check-in failed | `checkin.failed` alert |
| Disk use | Snapshots are pruned weekly; Settings shows database size |

Optionally point Uptime Kuma at `https://gacha.<domain>/` and the worker health endpoint from inside the Docker network.

## 13.3 When a source breaks

1. Read the error in Settings → Data sources and the latest `snapshots` row for that source.
2. Save the new raw response as a fixture, update the parser until the fixture test passes, keep the old fixture test too if the old format can still appear.
3. Re-run normalise from stored snapshots (`cli.ts renormalise <source>`) so no data is lost for the days it was broken.
4. Release a patch version ([12.5](17-phase-12-containers-ci-releases-and-unraid.md#125-release-workflow--githubworkflowsreleaseyml)). Until the fix ships, the admin inbox ([8.10](10-phase-8-app-sign-in-profiles-security.md#810-admin-alerts-when-data-pulling-fails)) lists what is missing; fill it in as fallbacks and they retire by themselves once the source works again.

While it is broken, the last good data stays in place and its age shows next to each value, so nothing silently goes wrong.

## 13.4 Patch-day routine (about 10 minutes)

The automation does the work; this list checks it:

- [ ] Version update notice parsed: banners for the new phase have start times (Calendar).
- [ ] New agents appear with faction, Additional Ability and icons (Agents page).
- [ ] Rule review queue has proposals for new agents; approve or reject them.
- [ ] Tier and usage data refreshed after the first endgame reset (Meta page diff).
- [ ] Codes from the livestream redeemed (Today page).
- [ ] Wanted-agent alerts arrived for anything announced.
- [ ] Beta toggle: switch off beta data for the version that just went live.

## 13.5 Dependency and genshin.py upgrades

Merge Dependabot pull requests when CI is green. For genshin.py: read its changelog, bump the pin, run the sidecar tests and the manual live script against your account, then release. If HoYoLAB changes an endpoint before genshin.py catches up, the affected jobs fail with clear codes and the rest of the app keeps working.

## 13.6 Changelog and versions

Add a line to `CHANGELOG.md` under an Unreleased heading with each user-visible change. At release, rename it to the version and date, tag, and push ([12.5](17-phase-12-containers-ci-releases-and-unraid.md#125-release-workflow--githubworkflowsreleaseyml)). Bump the minor version for features and the patch version for fixes.

## Done when

- [ ] A restore from backup has been tested end to end.
- [ ] Every signal in 13.2 has fired at least once in a test and reached you.
- [ ] The patch-day checklist is saved as an issue template in the repository.

---

[← Phase 12C — Offline edits (queued)](19-phase-12c-offline-edits.md) · [Contents](README.md) · [Appendix A — Features to sections →](21-appendix-a-features-to-sections.md)
