[← Phase 9D — Completeness: databases, endgame archive, build tools, account history, event guides](14-phase-9d-completeness-databases-endgame-archive-build.md) · [Contents](README.md) · [Phase 11 — Testing →](16-phase-11-testing.md)

# Phase 10 — More games

**On this page:** [10.1 Generalise the engine first](#101-generalise-the-engine-first) · [10.2 Steps for each game](#102-steps-for-each-game) · [10.3 HoYoverse games (Star Rail, Genshin)](#103-hoyoverse-games-star-rail-genshin) · [10.4 Wuthering Waves](#104-wuthering-waves) · [10.5 Arknights: Endfield and Silver Palace](#105-arknights-endfield-and-silver-palace) · [10.6 Each game's own systems](#106-each-games-own-systems) · [10.7 Across games](#107-across-games) · [Done when](#done-when)

Phase 10 adds the other five sections one game at a time, through the adapter contract from [Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md). Do them in this order, because each reuses more of what exists: Honkai: Star Rail, Genshin Impact, Wuthering Waves, then Arknights: Endfield and Silver Palace.

## 10.1 Generalise the engine first

The [Phase 5](07-phase-5-the-engine.md) engine has ZZZ assumptions. Move them behind the adapter before adding a game:

| ZZZ assumption | Becomes |
| --- | --- |
| Teams of 3 | `adapter.team.size` (4 for Genshin and HSR, 3 for WuWa; check each new game in-game) |
| Roles Attack / Stun / Anomaly / Support / Defense / Rupture | `adapter.team.roles` with which count as damage, sustain and support |
| Additional Ability scoring | `adapter.team.extraParts(team)`: a function returning extra score parts (ZZZ: AA and Disorder; Genshin: elemental reactions and resonance; HSR: break and follow-up archetypes) |
| Shiyu (2 teams) / Deadly Assault (3) | `adapter.endgame` list of modes with team counts |
| Mindscape, W-Engine, Polychrome | `adapter.labels` (already there since 2.3) |

Run the ZZZ tests after the move: nothing about ZZZ results may change.

## 10.2 Steps for each game

1. `cp -r packages/adapters/_template packages/adapters/<game>` and rename the package. The first time, create \_template from the ZZZ adapter: copy it, empty every sources list and pity value, and keep the file layout and test setup.
2. Fill `labels`, `pity`, `team` and `endgame`. Take every rate from the game's in-game details page and store the source in a comment and in provenance.
3. Write the sources, each with fixture tests, in the same order as [Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md): static data → wiki details → news → meta → codes, plus the manual sources from 8.8, which every adapter includes.
4. Add the game to the sidecar if it is a HoYoverse game ([10.3](#103-hoyoverse-games-star-rail-genshin)) or write its account import ([10.4](#104-wuthering-waves)).
5. Add the theme tokens and skin ([6.3](08-phase-6-web-app.md#63-theme-system)) from the mockup's theme for that game.
6. Enable the game id in the `[game]` param matcher. The “coming soon” page disappears and every [Phase 6](08-phase-6-web-app.md) page works with its labels.

## 10.3 HoYoverse games (Star Rail, Genshin)

These reuse almost everything:

| Piece | Star Rail | Genshin |
| --- | --- | --- |
| Static data | Enka store `store/hsr/` | Enka store `store/gi/` |
| News | `getNewsList?gids=6` | `getNewsList?gids=2` |
| Wiki | HoYoWiki with `x-rpc-wiki_app: hsr` | HoYoWiki with `x-rpc-wiki_app: genshin` |
| Roster | genshin.py `get_starrail_characters` | genshin.py `get_genshin_detailed_characters` |
| Endgame | `get_starrail_challenge`, `get_starrail_pure_fiction`, `get_starrail_apc_shadow` | `get_genshin_spiral_abyss`, `get_imaginarium_theater` |
| Notes | `get_starrail_notes` | `get_genshin_notes` |
| Gacha log | `warp_history` | `wish_history` |
| Check-in, codes | already work: the `checkin` and `codes` jobs loop over every linked game |  |

Before writing each sidecar route, check the method name and signature in the installed genshin.py (as in 4.5); add routes under `/hsr/...` and `/genshin/...`.

## 10.4 Wuthering Waves

- **Static data and wiki:** encore.moe's API (verified earlier for character data); store with `community` confidence where it is not from Kuro directly.
- **News:** Kuro's official site news and in-game announcements feed; find the JSON the site loads in the browser's network tab and use that URL.
- **Roster:** there is no HoYoLAB equivalent. Import from the gacha log (owned characters and duplicates count as Sequences), then let the user correct levels on the roster page. Mark those values `user`.
- **Gacha log:** the in-game convene history URL (record query link) pasted once, like ZZZ's authkey.
- **Check-in:** not supported; hide the check-in strip for this game.

## 10.5 Arknights: Endfield and Silver Palace

Both are newer, and their public data sources are not established in this guide. Start each with a source survey before writing code:

1. List official channels (site news JSON, in-game announcements) and community data sites, and check each one's terms.
2. Write `docs/sources-<game>.md` with what each provides and its confidence.
3. Build only the sources that exist. If there is no roster source, the roster comes from the gacha log or manual entry marked `user`, which the minimal-manual-data rule allows only as a last resort.
4. Ship the section once it has at least characters, banners and a calendar; teams and planning follow when meta data exists.

## 10.6 Each game's own systems

“The same screens” is not enough: each game has systems ZZZ does not. Add them per adapter, each with its own Database kinds and planner logic:

| Game | Systems to add | Likely source (check first) |
| --- | --- | --- |
| Genshin Impact | Artifact sets; the weekday schedule for talent-book and weapon domains; the interactive map (link to HoYoLAB's) | Enka store and HoYoWiki Genshin; the schedule from each material's “obtain” text |
| Honkai: Star Rail | Relic and planar sets; Simulated and Divergent Universe blessings and curios | Enka store and HoYoWiki Star Rail |
| Wuthering Waves | Echoes and Sonata sets; Tower of Adversity | encore.moe |
| Arknights: Endfield | Factory and base-building (production chains, power) | endfield.wiki.gg (CC BY-SA 4.0) |

The farming planner ([5.10](07-phase-5-the-engine.md#510-farming-planner)) uses the domain schedule: “what to farm today” skips materials whose domain is closed today.

## 10.7 Across games

- **Combined calendar:** one Gantt and one iCal feed with every game's banners, events and resets, filterable by game.
- **Combined wishlist and this week:** on the hub, what is live, ending or worth pulling in every game this week, ranked by the same pull-priority logic per game.
- **One alerts digest:** the weekly digest ([7.7](09-phase-7-notifications-and-the-weekly-digest.md#77-weekly-digest)) covers all games.

## Done when

- [ ] ZZZ results are unchanged after the engine generalisation.
- [ ] Star Rail and Genshin sections show your real roster, banners, teams, odds and check-in.
- [ ] Wuthering Waves shows characters, banners and odds from the gacha log.
- [ ] Endfield and Silver Palace each have a source survey and at least the calendar and character list.

---

[← Phase 9D — Completeness: databases, endgame archive, build tools, account history, event guides](14-phase-9d-completeness-databases-endgame-archive-build.md) · [Contents](README.md) · [Phase 11 — Testing →](16-phase-11-testing.md)
