# Data sources (ZZZ)

Every outside request goes through `@gp/http`. It sends the User-Agent
`GachaPlanner/1.0 (self-hosted; +https://github.com/Anti049/gacha-db)`. You can override it with `GP_USER_AGENT`.
It also keeps a minimum gap between requests to the same host, and it reuses ETags where a host sends them.

Nothing is fetched to get around a block. A source that refuses us is turned off rather than worked around.

The robots.txt checks below were made on 2026-12-08. Look at them again when a source starts failing or a
site changes owner.

| Source id | Host | What it gives | Cadence | robots.txt (2026-12-08) | Notes |
| --- | --- | --- | --- | --- | --- |
| `enka-store` | raw.githubusercontent.com (EnkaNetwork/API-docs) | Agent and W-Engine store data | daily 04:00 | GitHub raw files, no crawl rules for repo content | A public repo that is meant to be consumed. Icons come from enka.network and are cached once. |
| Enka showcase import | enka.network | A player's public showcase (on demand, by UID) | on request | No rules: only a content-signals notice with no values set | One request per UID lookup, never scheduled. |
| `hoyowiki` | sg-wiki-api(-static).hoyolab.com | Faction, kit text, catalog (discs, Bangboo, materials, enemies) | daily 04:30; catalog weekly | hoyolab.com disallows only `/genshin` | Public JSON the wiki site itself uses. Kit HTML is sanitised on ingest. |
| `hoyolab-news` | bbs-api-os.hoyolab.com | Version notices, banners, events, announcements | every 15 min | hoyolab.com disallows only `/genshin` | Official notices. The polite-fetch gap is 2 s per host. |
| `zzz-build` | www.zzz-build.com | Builds, tiers, team usage, event list (OCR) | every 6 h; builds daily | No Disallow rules | Reads the JSON-LD the pages publish, not their layout. No review text is stored. |
| `hoyo-codes` | hoyo-codes.seria.moe | Redemption codes | hourly | No rules: only a content-signals notice with no values set | A public API. |
| `ennead` | api.ennead.cc | Redemption codes (second source) | hourly | No rules: only a content-signals notice with no values set | A public API. |
| `fandom` (Phase 9C) | zenless-zone-zero.fandom.com (MediaWiki API) | Agent lore and voice-over text, outfits, story episodes and commissions, factions, systems, terms, NPCs, game modes | daily 05:15 (revision ids first; only changed pages are fetched, 50 per request) | Not readable: robots.txt answers non-browser clients with a Cloudflare challenge (403) | The API itself answers normally at one request every 2 s. Text is CC BY-SA 3.0 and is shown with the page title, link and licence. Images and audio stay on the wiki (file names only). Set `GP_WIKI=off` to turn this source off. |
| zzz-build articles (Phase 9C) | www.zzz-build.com `/patch-notes`, `/news/<slug>` | News: headline, the site's share summary, date, image link; embedded video links; how-to guide names | every 2 h | No Disallow rules | JSON-LD only. The article text is never stored; every item links to the site. |
| YouTube Data API v3 (Phase 9C) | www.googleapis.com | Latest uploads of the official channel and the channels you follow (News → Your channels) | daily 06:40, only with `YOUTUBE_API_KEY` | youtube.com disallows `/feeds/videos.xml`, so the public channel feeds are not used | One playlistItems call (1 quota unit) per channel. Title, channel, date, thumbnail and link only. |
| Review links (Phase 9C) | prydwen.gg, zzz-build.com | A review link per agent | weekly | — | Links are built from agent names; neither site is fetched for this. |
| HoYoWiki menus (Phase 9D) | sg-wiki-api(-static).hoyolab.com | Enemy weakness/resistance, type and intel (catalog); Resonium, Gear, Combat, Hollow Exploration, Business, Arcade, NPCs, districts, factions, city and encyclopedia entries | weekly (Tuesday 05:15); entries read in the last 6 days are skipped | hoyolab.com disallows only `/genshin` | Same public JSON as `hoyowiki`, at the same 0.8 s gap. Pictures stay on HoYoLAB (links only). `GP_HOYOWIKI=off` turns the extra menus off. |
| Fandom event and achievement pages (Phase 9D) | zenless-zone-zero.fandom.com (MediaWiki API) | Each running event's wiki page (event guides); the achievement list (only while a profile has the optional checklist on) | daily with the wiki job; achievements weekly | Not readable (see `fandom`) | Same rules as `fandom`: CC BY-SA text with link and licence, `GP_WIKI=off` turns both off. |
| HoYoLAB income ledger (Phase 9D) | sidecar → HoYoLAB (genshin.py `get_zzz_diary`, `get_zzz_diary_detail`) | Polychromes per month by source, tapes per month | daily 02:50; past months once | — (signed-in account API) | Your own account data, through the sidecar like the other account jobs. |
| `manual-override` / `manual-fallback` | (this app) | Admin-entered values (Phase 8.8) | on save and in every sync | — | The fallback retires automatically once a real source has the value. |

## Not used

| Site | Why |
| --- | --- |
| Prydwen (prydwen.gg) | Its bot protection blocks automated access. We respect that and do not work around it. Agent pages link to it. |
| YouTube channel feeds (`/feeds/videos.xml`) | Disallowed by youtube.com's robots.txt. Videos come from the YouTube Data API instead, and only when you set an API key. |

## Account data (not scraped)

These features use your own HoYoLAB sign-in, through the Python sidecar and genshin.py: roster, notes,
endgame, the in-game calendar, check-in, codes and Mimo. That is one request per account per job, and calls
for the same account never run in parallel. Cookies are sealed with `APP_SECRET`, and the sidecar never
stores them.
