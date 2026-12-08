[← Phase 13 — Running it: backups, monitoring, patch days](20-phase-13-running-it-backups-monitoring-patch.md) · [Contents](README.md) · [Appendix B — What each phase builds on →](22-appendix-b-what-each-phase-builds-on.md)

# Appendix A — Features to sections

Every feature in the Feature List spreadsheet, with the section that builds it. A feature is done when its last listed section's Done-when boxes are ticked.

| # | Feature | Built in |
| --- | --- | --- |
| 1 | Agent & W-Engine sync | 2.5, 3.1 |
| 2 | Official agent details | 2.6 |
| 3 | Banner & announcement tracking | 2.7, 4.10 (official calendar) |
| 4 | Event calendar & rewards | 2.7, 2.8 |
| 5 | Event Polychrome amounts from images | 2.10 |
| 6 | Tier lists & meta teams | 2.8 |
| 7 | Direct Prydwen source | 2.8 (optional, off by default) |
| 8 | Opt-in beta data | 2.11, 6.9 |
| 9 | Sync health page | 2.12, 6.9 |
| 10 | UID import (fallback) | 6.7 |
| 11 | Pull history import | 4.5, 6.7 |
| 12 | HoYoLAB sign-in (email + password) | 4.7–4.9, 6.7 |
| 13 | Material inventory | 5.10, 6.4 (Goals page; typed by you until an inventory source exists) |
| 14 | Best teams | 5.3–5.5, 6.5 |
| 15 | Pull priority | 5.7, 6.4 |
| 16 | Free S-rank selector ranking | 5.7, 6.4 |
| 17 | “Can I afford it?” + earn-it checklist | 5.9, 6.6 |
| 18 | Build materials & farming | 5.10, 6.4 |
| 19 | Wanted alerts | 7.1–7.4 |
| 20 | Endgame-aware teams | 5.6, 6.4 |
| 21 | Goal planner + “what to farm today” | 5.10, 6.4 |
| 22 | Calendar + iCal feed | 6.8 |
| 23 | Rerun predictor | 6.8 |
| 24 | Probability calculator | 5.8, 6.6 |
| 25 | Bangboo & owned-W-Engine picks | 2.6, 5.13, 6.5 |
| 26 | Build scoring | 5.13, 6.4 |
| 27 | Upcoming kits & patch diffs | 2.11, 6.4 (Meta) |
| 28 | Usage trends | 2.8, 6.4 (Meta) |
| 29 | Redemption codes | 2.9, 4.10 |
| 30 | Your own tier list | 6.4 (Meta) |
| 31 | More alerts | 7.1, 7.2 |
| 32 | Multiple profiles | 6.9, 8.3 |
| 33 | Genshin Impact & Honkai: Star Rail | 10.1–10.3 |
| 34 | Wuthering Waves, Arknights: Endfield, Silver Palace | 10.4, 10.5 |
| 36 | Daily check-in | 4.6, 4.10 |
| 37 | HoYoLAB Traveling Mimo | 4.6, 6.9 |
| 38 | “Today” checklist from your live account | 4.10 (notes), 6.4 |
| 39 | Inter-Knot Membership expiry reminder | 4.10 if the notes response includes it, otherwise a date you enter on the Today page; alert in 7.1 |
| 40 | Multi-banner simulator | 5.9, 6.6 |
| 41 | Weekly digest | 7.7 |
| 42 | Home Assistant / MQTT sensors | 7.6 |
| 43 | Browser push notifications | 7.5 |
| 44 | Backup & export | 3.1 (`backup` job), 13.1 |
| 45 | Endgame score history | 4.10 (`endgame_runs`), 6.4 |
| 46 | Team builder (current + projected roster) | 5.5, 6.5 |
| 47 | Synergy & anti-synergy model | 5.2–5.4 |
| 48 | AI rule extraction + review queue | 9.3, 9.4 |
| 49 | “Why this team” explanations | 9.5 |
| 50 | Ask your roster | 9.6 |
| 51 | Patch impact summaries | 9.7 |
| 52 | Score weight calibration | 5.11 |

Feature 35 (top-up value calculator) was dropped. Features 78–96 (completeness) are built in 9D, 10.6 and 10.7. Global search and Ask, the agent page's lore, voice, outfit, media, story, review, how-to-play and activity-tier tabs, Database story and missions, Team Builder guides and pull advice, and the Activities, News, Patch Timeline and Guides pages are built in 9C. The item Database with recommended agents, Agents sorting and filters, and the Akademiya-style agent page are built in 2.6 and 6.11. Daily-automation control (gacha-dailies), patch-aware scheduling, farming targets for the bots and inventory capture are built in 9B. Added after the spreadsheet: admin manual data entry ([8.7](10-phase-8-app-sign-in-profiles-security.md#87-admin-role), [8.8](10-phase-8-app-sign-in-profiles-security.md#88-manual-data-entry-fallback-and-override)), admin image uploads ([8.9](10-phase-8-app-sign-in-profiles-security.md#89-image-uploads)) and admin alerts for failed pulls and data gaps ([8.10](10-phase-8-app-sign-in-profiles-security.md#810-admin-alerts-when-data-pulling-fails)).

Feature 97 (per-game subdomains) is built in 6.12, with its shared sign-in cookie in 8.2 and its proxy and host settings in 12.1 and 12.7.

Features 98–100 (desktop app, mobile app, read-only offline mode) are built in 12B, on the shared UI package from 6.13; feature 101 (queued offline edits) is built in 12C. The Cloudflare Tunnel is an option in 12.7.

---

[← Phase 13 — Running it: backups, monitoring, patch days](20-phase-13-running-it-backups-monitoring-patch.md) · [Contents](README.md) · [Appendix B — What each phase builds on →](22-appendix-b-what-each-phase-builds-on.md)
