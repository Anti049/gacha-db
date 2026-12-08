[← Phase 9B — Controlling the daily-automation VM (gacha-dailies)](12-phase-9b-controlling-the-daily-automation-vm.md) · [Contents](README.md) · [Phase 9D — Completeness: databases, endgame archive, build tools, account history, event guides →](14-phase-9d-completeness-databases-endgame-archive-build.md)

# Phase 9C — Knowledge hub: search, guides, activities, news and story

**On this page:** [9C.1 New sources](#9c1-new-sources) · [9C.2 Schema](#9c2-schema) · [9C.3 Jobs](#9c3-jobs) · [9C.4 Global search and Ask](#9c4-global-search-and-ask) · [9C.5 Pull advice](#9c5-pull-advice) · [9C.6 Team Builder guides](#9c6-team-builder-guides) · [9C.7 Agent page additions](#9c7-agent-page-additions) · [9C.8 Database additions](#9c8-database-additions) · [9C.9 New pages](#9c9-new-pages) · [9C.10 Done when](#9c10-done-when)

Phase 9C turns the planner into a one-stop site: a global search-and-ask bar, lore, voice lines, outfits, media, story and reviews on agent pages, rotation and contribution guides and pull advice in the Team Builder, and new Activities, News, Patch Timeline and Guides pages. It builds on Phases 0–9 (it reuses the AI provider and tools from [Phase 9](11-phase-9-ai-assist.md)) and nothing before it changes. [Phase 10](15-phase-10-more-games.md) games plug into the same tables through their adapters.

## 9C.1 New sources

| Source | Gives | How | Use rules |
| --- | --- | --- | --- |
| ZZZ wiki (Fandom, MediaWiki API) | Lore and history, voice-over text, outfits, media lists, story episodes and commissions, activity pages, glossary terms | `https://zenless-zone-zero.fandom.com/api.php` with `action=parse&page=<title>&prop=wikitext\|sections\|revid` and `list=categorymembers` for categories. Agent subpages follow the pattern `<Agent>/Lore`, `/Dialogue`, `/Fashion`, `/Media`, `/Voice-Overs` (not every agent has every page yet) | Licensed CC BY-SA: store and show it with the page title, a link and the license on every block. Poll `list=recentchanges` daily and re-fetch only changed pages; one request per second |
| zzz-build articles | News and guide articles | The `/patch-notes` list and `/news/<slug>` pages | Title, date, category, summary and link only; the article itself opens on their site |
| YouTube Data API v3 | Reviews and guides from your preferred channels, official trailers and agent demos | `search.list` with `channelId` and `q=<agent>`, then `videos.list` for duration. Needs `YOUTUBE_API_KEY` | Searches have their own limit of 100 calls a day, so read each preferred channel's uploads playlist instead (playlistItems.list, 1 unit of the 10,000 daily units) and match titles against agent names; search only as a fallback, and cache the results. Show videos as YouTube embeds |
| Review sites (Prydwen and others) | Agent reviews and ratings | Link, plus the rating where the page publishes one as data | Do not copy review text. Store the link and, at most, a two-sentence summary for your own use. Prydwen refuses non-browser requests, so treat it as link-only unless you later add a browser fetch and its terms allow it |
| Engine and your data | Activity tiers, pull advice, team contribution | [Phase 5](07-phase-5-the-engine.md) functions | Already yours |

**Voice audio.** Many wiki voice-over pages link audio files hosted by the wiki: link to those rather than copying them. Extracting audio from the game's own files is possible with community data-mining tools, but it breaks the games' terms and must be redone each patch; leave it out, or build it as an optional, off-by-default importer for personal use only.

## 9C.2 Schema

Add these tables (generate and migrate). Each has `game`, `provenance` and, for wiki content, the page `revid`:

| Table | Holds |
| --- | --- |
| `wiki_pages` | title, revid, sections json, plain text, license, url |
| `voice_lines` | character id, title (for example “About Sunna”), text, audio url, unlock condition |
| `outfits` | character id, name, how obtained, image |
| `media` | character id, kind (trailer, demo, artwork, video), title, url, thumbnail, channel, published |
| `reviews` | character id, site, url, rating, short summary |
| `story` | arc, chapter, episode, title, sort order, version, character ids, summary, url |
| `activities` | id, name, kind (endgame, permanent, event), reset rule, rewards per cycle, current season json, wiki url |
| `articles` | source, kind (news, guide, patch), title, date, category, summary, image, url |
| `guides` | id, subject (agent, team, activity, system), kind (how-to-play, rotation, contribution, strategy, basics), body markdown, steps json, origin (wiki, written, ai), status (proposed, approved) |
| `investment_values` | character id, investment (M1–M6, signature W-Engine), team gain, source, status |

**Search index.** Create a SQLite FTS5 table `search_index(game, kind, ref, title, body)` (Bun's SQLite includes FTS5). Every agent, item, story entry, activity, guide, article, glossary term and wiki page writes one row; a `search-index` subscriber updates rows when their source changes. For meaning-based matches, add embeddings later (a local embedding model through Ollama plus the sqlite-vec extension); FTS5 is enough to start.

## 9C.3 Jobs

| Job | Cadence | Does |
| --- | --- | --- |
| `wiki` | daily | Recent changes → re-parse changed pages into the tables above |
| `articles` | every 2 h | zzz-build article list |
| `videos` | daily | Read preferred channels' upload lists and match videos about agents released or announced in the last 60 days |
| `reviews` | weekly | Check stored review links still resolve; add links for new agents |
| `guides-ai` | on `character.new`, on demand | Draft how-to-play, rotation and contribution guides into the review queue ([9C.6](#9c6-team-builder-guides)) |

## 9C.4 Global search and Ask

Put one box in the top bar of every page (and the hub), focused with `/` or Ctrl+K.

1. **As you type:** FTS5 results grouped by kind (Agents, Items, Activities, Story & terms, Guides, News), each a link to its page. No AI involved; works with AI set to Off.
2. **Press Enter or “Ask”:** the question goes to the [Phase 9](11-phase-9-ai-assist.md) provider with the 9.6 tools plus `search_knowledge(q)` (FTS hits with snippets and links), `get_agent`, `get_item`, `get_activity`, `get_guide`, `get_story` and `compare_investments` ([9C.5](#9c5-pull-advice)). The answer must cite the page or source for each claim, and links open inside the app where the page exists.

How the example questions are answered:

| Question | Tools it uses |
| --- | --- |
| What are some good Pyrois teams? | `best_teams(includes: Pyrois)` + usage from 5.6 |
| What is Hollow Zero? | `get_activity(hollow-zero)` + its wiki page |
| What's a good strategy for Enigma of the Labyrinth? | `get_activity` + strategy guides for it + your best teams for it |
| What's the fastest way to farm Dennies? | `search_knowledge(Dennies)` → material entry with sources, then Battery cost per run from `materials` |
| Sunbringer M1 or Robin W1? | `compare_investments` |

## 9C.5 Pull advice

Add `compareInvestments(options, x)` to the engine: each option is a new agent, a Mindscape (or Eidolon) level, or a signature W-Engine (or Light Cone). For each it returns the team gain (5.7 for new agents; `investment_values` for Mindscapes and signatures), the expected pulls from your current pity and guarantee ([5.8](07-phase-5-the-engine.md#58-pull-odds)), and gain per 100 pulls, then ranks them. It handles both kinds of question:

- **ZZZ:** Sunbringer M0W1 and Robin M0W0, “M1 or W1?” compares Sunbringer M1 against Robin's signature W-Engine.
- **Star Rail:** with a full team at E0 and a candidate new character, it compares the new character's gain against each existing member's next Eidolon on that team.

`investment_values` starts empty: for each new agent, the `guides-ai` job proposes a gain per Mindscape and signature from the kit text and guides, and you approve it in the review queue, as with rules ([9.4](11-phase-9-ai-assist.md#94-review-queue)). Unreviewed values show as “estimate”.

## 9C.6 Team Builder guides

For the selected team, add four panels:

- **Rotation:** ordered steps `{agent, action, why}` with the team order from 5.4, for example “Remielle: EX Special to open”.
- **How to play:** a short plan for the team's damage window and how each mechanic is applied (for Sunbringer, how Gash is applied and when to cash it in).
- **Contribution:** what each agent brings and why, built from the score parts ([5.3](07-phase-5-the-engine.md#53-team-score)) plus guide text.
- **Pull advice:** `compareInvestments` for the team's members and any projected agent.

Rotation and how-to-play text comes from approved guides. When none exists, the `guides-ai` job drafts one from the kits and score parts, shown with an AI label and a “needs review” mark until you approve it.

## 9C.7 Agent page additions

Add tabs to the [Phase 6](08-phase-6-web-app.md) agent page: **Lore** (profile, history, trivia from the wiki), **Voice lines** (text with audio links where the wiki has them), **Outfits**, **Media & videos** (official trailers and demos, then videos from your preferred channels per game, chosen in Settings), **Story** (episodes and commissions the agent appears in), **Review** (links and ratings), **How to play** (mechanics, rotation, applying their mechanic), and **Activity tiers** (a tier per activity from usage percentiles for Shiyu Defense and Deadly Assault, and from approved guides for modes without usage data; “no data” otherwise).

## 9C.8 Database additions

- **Story:** a timeline by version, then arc, chapter and episode, with the agents in each, from the wiki's episode categories.
- **Missions:** commissions and agent stories, filterable by type, version and agent.
- **Terms:** locations, factions, organizations and glossary pages.
- **Search across all of it:** the same FTS5 index, scoped to the Database.

## 9C.9 New pages

| Page | Shows |
| --- | --- |
| Activities | Each mode (Shiyu Defense, Deadly Assault, Hollow Zero, Enigma of the Labyrinth, events): current season and reset timer, rewards per cycle, your progress where HoYoLAB reports it, your best teams for it ([5.6](07-phase-5-the-engine.md#56-teams-for-an-endgame-mode)), mechanics and strategy guides |
| News | One feed of official notices ([2.7](04-phase-2-sync-pipeline-and-the-zzz.md#27-source-hoyolab-news-banners-events-announcements)), zzz-build articles, preferred-channel videos and new codes, filterable by source and kind, with items about wanted agents marked |
| Patch Timeline | Versions on a time axis with their phases, banners, new agents, new modes and events; past versions from history, the next one from announcements (and beta data if you opted in) |
| Guides | An index of basics, systems, activity strategies, agent how-to-plays and team guides, internal and external, plus a Markdown editor for admins to write their own |

## 9C.10 Done when

- [ ] Typing “dennies” shows instant results; asking the five example questions returns answers with links to in-app pages and sources.
- [ ] Pyrois's page shows lore, outfits and media from the wiki with attribution, and videos from a preferred channel.
- [ ] “Sunbringer M1 or Robin W1?” returns a ranked comparison with pulls needed from your pity.
- [ ] A team in the Team Builder shows rotation, how-to-play, contribution and pull advice, each marked approved or AI draft.
- [ ] Activities, News, Patch Timeline and Guides pages render from synced data.

---

[← Phase 9B — Controlling the daily-automation VM (gacha-dailies)](12-phase-9b-controlling-the-daily-automation-vm.md) · [Contents](README.md) · [Phase 9D — Completeness: databases, endgame archive, build tools, account history, event guides →](14-phase-9d-completeness-databases-endgame-archive-build.md)
