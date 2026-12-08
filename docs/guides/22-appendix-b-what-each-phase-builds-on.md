[← Appendix A — Features to sections](21-appendix-a-features-to-sections.md) · [Contents](README.md) · [Appendix C — Environment variables →](23-appendix-c-environment-variables.md)

# Appendix B — What each phase builds on

Each phase uses only the phases in its “Builds on” column. Where a later phase extends an earlier one, the later phase says so and makes the change itself.

| Phase | Builds on | Extends earlier phases by adding |
| --- | --- | --- |
| 0 Repository | Prerequisites | — |
| 1 Database | 0 | — |
| 2 Pipeline | 0, 1 | `bangboos` table (1) |
| 3 Worker | 0–2 | — |
| 4 Sidecar | 0–3 | account jobs (3), `endgame_runs` and `redeemed` tables (1), calendar source (2) |
| 5 Engine | 0–4 | `engine.refresh` subscriber (3), `material_costs`, `materials`, `builds`, `engine_cache` tables (1), materials and builds parsing (2) |
| 6 Web app | 0–5 | `engine` on-demand job (3) |
| 7 Notifications | 0–6 | `notifier` subscriber, `digest` job, timer events (3), Alerts card (6) |
| 8 Security | 0–7 | `users`, `sessions`, manual\_entries, assets, data\_gaps, audit\_log tables (1), manual source and failure events (2), gaps and merge-manual jobs (3), admin alerts (7), sign-in and admin pages (6) |
| 9 AI | 0–8 | `rules` job, `ai.queue` subscriber (3), review and summary panels (6), optional alert (7), digest section (7) |
| 10 More games | 0–9 | adapter-driven team rules (5), sidecar routes (4), themes (6) |
| 11 Testing | 0–10 | seeded test database (1) |
| 12 Deployment | 0–11 | release workflow (0) |
| 13 Operations | 0–12 | export and import (6) |

[Phase 9B](12-phase-9b-controlling-the-daily-automation-vm.md) (daily-automation VM) builds on 0–9 and adds `automation_runs` and `automation_game_results` tables (1), the `dailies-poll` job and `dailies-guard` subscriber (3), automation alerts (7), the Today page's in-game row (6) and the admin Automation page (8). No later phase depends on it, so it can be skipped.

[Phase 9C](13-phase-9c-knowledge-hub-search-guides-activities.md) (knowledge hub) builds on 0–9 and adds the wiki, article, video, review, story, activity, guide and investment tables plus the FTS5 search index (1), the `wiki`, `articles`, `videos`, `reviews` and `guides-ai` jobs and the `search-index` subscriber (3), `compareInvestments` (5) and the new pages and tabs (6). [Phase 10](15-phase-10-more-games.md) games add their own wiki and news sources to the same tables.

[Phase 9D](14-phase-9d-completeness-databases-endgame-archive-build.md) builds on 0–9C and adds `wiki_entries` and `endgame_cycles` (1), the `ledger` job and two sidecar routes (3, 4), build cards, comparison and the limited disc optimizer (5, 6), event pages, the share link, the manifest and message files (6, 7). [Phase 10](15-phase-10-more-games.md) adds each game's own systems ([10.6](15-phase-10-more-games.md#106-each-games-own-systems)) and the cross-game views ([10.7](15-phase-10-more-games.md#107-across-games)).

[Phase 12B](18-phase-12b-desktop-and-mobile-apps.md) builds on 6.12 (subdomains), 6.13 (shared UI and data layer), 7 (the notifier, for the new `app` channel), 8.2 (sessions, for device registration and pairing), 9C (search) and 12 (a public HTTPS address and the release workflow). [Phase 12C](19-phase-12c-offline-edits.md) builds on 12B.

---

[← Appendix A — Features to sections](21-appendix-a-features-to-sections.md) · [Contents](README.md) · [Appendix C — Environment variables →](23-appendix-c-environment-variables.md)
