# Changelog

Written by hand. Add a line under `## Unreleased` with each user-visible change. At release, rename that
heading to `## vX.Y.Z (date)` (minor for features, patch for fixes) and push the tag; the release workflow
uses that section as the GitHub Release notes and fails if it is missing.

## Unreleased

## v0.1.0 (first release)

The ZZZ planner, end to end:

- Game data synced automatically: Enka, HoYoWiki, HoYoLAB notices, zzz-build tiers, usage, builds and events,
  redemption codes, OCR of event art, opt-in beta data, and an admin fallback with uploads when a source fails.
- HoYoLAB sign-in through the sidecar (password, captcha, email code) with sealed cookies: roster, pity,
  real-time notes, endgame results, income ledger, daily check-in, code redemption and Traveling Mimo.
- The engine: team scores with synergies and clashes, endgame squads, pull odds and plans, farming,
  build scores, investment comparisons and a limited disc optimizer.
- Pages from the mockups: Dashboard, Today, Agents, Agent, Team Builder, Endgame (with the cycle archive),
  Pulls, Goals, Calendar (iCal feed), Tiers, Meta, Database, Activities, News, Timeline, Guides, Search and
  Ask, Compare agents with build cards, Your account over time, event guides.
- Alerts on Discord, email, browser push and Home Assistant, and a weekly digest.
- Sign-in with profiles, admin data entry and audit log; AI assist with Claude or Ollama (optional).
- Control of the gacha-dailies VMs.
- Installable web app with offline pages; interface language switch (English, Japanese).
- Tests: unit, fixtures, components, end-to-end journeys, nightly live source checks, coverage gates.
- Docker images for web, worker and sidecar, a compose file, and the Unraid guide in docs/deploy.md.
- Apps for Windows, macOS and Linux (Android and iOS from the same project): your server's pages with a
  custom title bar, tray summary, notifications, a global search shortcut, deep links, biometric lock,
  QR pairing for phones, a read-only local copy when the server is unreachable, and signed self-updates
  (docs/apps.md). The web app gets a phone tab bar.
- Team scores use who is played together: each pair's share of endgame usage adds up to 10 points, so
  a trio nobody has logged yet still counts when its pairs are proven elsewhere. Triple-Anomaly teams
  count their cross-attribute partners as enablers.
- Admin → Import a synergy list: paste a guide's synergy section for an agent; its groups become
  proposed rules (12, 9, 6, 4, 3 points) in Team Builder's rule review. Only the names and groups are kept.
- Running it: `cli.ts restore` with checks, `cli.ts renormalise` to re-read stored source responses after a
  parser fix, a worker health check that catches a stalled scheduler or failed backup, database size and
  last backup in Settings, patch-day and broken-source issue templates (docs/running.md).
- Offline edits in the apps: wishlist, saved teams and goals change offline and are sent on the next Update,
  with conflicts resolved newest-wins and reported.
