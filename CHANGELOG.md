# Changelog

Written by hand. Add a section `## vX.Y.Z (date)` for each release before pushing its tag; the release
workflow uses that section as the GitHub Release notes and fails if it is missing.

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
- Offline edits in the apps: wishlist, saved teams and goals change offline and are sent on the next Update,
  with conflicts resolved newest-wins and reported.
