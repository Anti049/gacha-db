[← Phase 9C — Knowledge hub: search, guides, activities, news and story](13-phase-9c-knowledge-hub-search-guides-activities.md) · [Contents](README.md) · [Phase 10 — More games →](15-phase-10-more-games.md)

# Phase 9D — Completeness: databases, endgame archive, build tools, account history, event guides

**On this page:** [9D.1 More Database sections](#9d1-more-database-sections) · [9D.2 Endgame cycle archive](#9d2-endgame-cycle-archive) · [9D.3 Build tools](#9d3-build-tools) · [9D.4 Your account over time](#9d4-your-account-over-time) · [9D.5 Event guides](#9d5-event-guides) · [9D.6 Installable and multilingual](#9d6-installable-and-multilingual) · [9D.7 Done when](#9d7-done-when)

Phase 9D fills the remaining gaps against Prydwen, Akademiya, Game8, paimon.moe, Seelie and the wikis for ZZZ. It builds on Phases 0–9C (it reuses the [Phase 9C](13-phase-9c-knowledge-hub-search-guides-activities.md) search index and Database layout); nothing before it changes. The features for other games and across games are in [Phase 10](15-phase-10-more-games.md) ([10.6](15-phase-10-more-games.md#106-each-games-own-systems) and [10.7](15-phase-10-more-games.md#107-across-games)), because they need those games' adapters.

## 9D.1 More Database sections

Add these kinds to the Database ([6.11](08-phase-6-web-app.md#611-database-agents-sorting-and-the-agent-page)) and to the search index ([9C.2](13-phase-9c-knowledge-hub-search-guides-activities.md#9c2-schema)). All come from HoYoWiki menus listed by `get_menus` ([2.6](04-phase-2-sync-pipeline-and-the-zzz.md#26-source-hoyowiki-faction-additional-ability-kit-text)), so they need no new source:

| Kind | HoYoWiki menu | Shows |
| --- | --- | --- |
| Enemies | 13 Enemies (193 entries) | Faction, type, Weakness, Resistance, drops, variants; links from Shiyu and Deadly Assault stages |
| Gameplay systems | 16 Resonium, 25 Gear, 17 Combat, 19 Hollow Exploration, 18 Business, 20 Arcade | Hollow Zero buffs, gear, combat mechanics and minigames |
| NPCs and lore | 9 NPCs, 21 Districts, 22 Factions, 23 City, 26 Ridu Encyclopedia | Lore pages next to Story and Terms |
| Banner archive | none (your `banners` table) | Every past banner with featured agents and W-Engines, dates and version; the history behind the rerun predictor |

Store them in a generic `wiki_entries` table (game, menu id, entry id, name, fields json, modified at, provenance) instead of one table per kind; the Database page picks a layout per menu.

## 9D.2 Endgame cycle archive

Add `endgame_cycles` (game, mode, cycle start and end, stages json with enemies, weaknesses and buffs, top teams json from usage) and fill it in two ways:

- **From the first sync on:** each `meta` run ([3.1](05-phase-3-worker-and-scheduler.md#31-job-schedule)) stores the current Shiyu Defense and Deadly Assault cycle from zzz-build and HoYoWiki enemy data, closing a cycle when the next one starts.
- **Your results:** the `endgame` job ([4.10](06-phase-4-hoyolab-sidecar.md#410-add-the-account-jobs)) already stores your runs; link each to its cycle.

Cycles before your first sync only exist where a source still publishes them; check zzz-build and the wiki for past-cycle pages before promising a full history. Add a **stage page** for the current cycle: enemies per floor with weaknesses, the buff, and your two best teams for that stage ([5.6](07-phase-5-the-engine.md#56-teams-for-an-endgame-mode)).

## 9D.3 Build tools

- **Build cards:** render a PNG of one agent's build (portrait, stats, W-Engine, six discs, build score) on the server with `satori` and `@resvg/resvg-js` (`bun add satori @resvg/resvg-js`), and offer download and share.
- **Agent comparison:** `/[game]/compare?ids=a,b,c` shows two or three agents side by side: stats at a chosen level, kit summary, tier, usage, Additional Ability conditions and their best team with your roster.
- **Disc optimizer (limited):** HoYoLAB returns equipped discs only, so the optimizer only suggests swaps among discs your agents already wear, scored with the 5.13 build score. Say so on the page.
- **Damage calculator (optional, last):** per-agent formulas are large and change each patch; build it only after everything else, from the formulas Enka documents, and label it as an estimate.

## 9D.4 Your account over time

- **Income ledger:** add a `ledger` job (daily) calling genshin.py `get_zzz_diary(month)` and `get_zzz_diary_detail(month, type)` through two new sidecar routes. Store monthly totals and each income source (Polychromes and tapes), and show a monthly report with a chart and the split by source. The weekly digest ([7.7](09-phase-7-notifications-and-the-weekly-digest.md#77-weekly-digest)) gains a line from it.
- **Pull statistics:** from `pulls` ([4.5](06-phase-4-hoyolab-sidecar.md#45-zzz-data--srcsidecarzzzpy)): 50/50 win rate, average and median pity per S-rank, luck over time, and pulls spent per banner.
- **Achievements (optional):** list them from the wiki; completion is ticked by you, which is manual data, so the feature is off unless you turn it on.
- **Read-only share link:** a random-token URL that shows a chosen profile's roster and builds without signing in, revocable in Settings. It never shows accounts, alerts or AI.

## 9D.5 Event guides

For each event ([2.7](04-phase-2-sync-pipeline-and-the-zzz.md#27-source-hoyolab-news-banners-events-announcements)), an event page: how to unlock and complete it, stage or puzzle notes, the rewards and which are worth the time, from the official notice, the wiki page and approved guides ([9C.6](13-phase-9c-knowledge-hub-search-guides-activities.md#9c6-team-builder-guides)), with AI drafts marked as such. HoYoLAB web events that pay Polychromes are added from the HoYoLAB event notices and get a “do it” item on the Today page.

## 9D.6 Installable and multilingual

- **Installable and offline:** add a web manifest and let the service worker ([7.5](09-phase-7-notifications-and-the-weekly-digest.md#75-browser-push)) cache the app shell and the last data you viewed, so pages open offline with a “last synced” note.
- **Interface language:** keep all interface text in message files (`bun add @inlang/paraglide-js` or plain JSON per language), and request game text in the same language from each source (`x-rpc-language`, the wiki's language editions), falling back to English.

## 9D.7 Done when

- [ ] The Database shows enemies with weaknesses, the gameplay menus, lore pages and the banner archive, all searchable.
- [ ] The current Shiyu and Deadly Assault cycles have stage pages, and a closed cycle appears in the archive with your result.
- [ ] A build card downloads as an image, and comparing three agents works.
- [ ] The income report shows last month's Polychromes by source.
- [ ] The app installs to a phone home screen and opens the last viewed pages offline.

---

[← Phase 9C — Knowledge hub: search, guides, activities, news and story](13-phase-9c-knowledge-hub-search-guides-activities.md) · [Contents](README.md) · [Phase 10 — More games →](15-phase-10-more-games.md)
