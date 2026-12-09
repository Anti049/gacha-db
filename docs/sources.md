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
| `manual-override` / `manual-fallback` | (this app) | Admin-entered values (Phase 8.8) | on save and in every sync | — | The fallback retires automatically once a real source has the value. |

## Not used

| Site | Why |
| --- | --- |
| Prydwen (prydwen.gg) | Its bot protection blocks automated access. We respect that and do not work around it. |

## Account data (not scraped)

These features use your own HoYoLAB sign-in, through the Python sidecar and genshin.py: roster, notes,
endgame, the in-game calendar, check-in, codes and Mimo. That is one request per account per job, and calls
for the same account never run in parallel. Cookies are sealed with `APP_SECRET`, and the sidecar never
stores them.
