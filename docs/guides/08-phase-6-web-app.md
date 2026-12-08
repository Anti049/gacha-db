[← Phase 5 — The engine (teams, odds, plans, farming)](07-phase-5-the-engine.md) · [Contents](README.md) · [Phase 7 — Notifications and the weekly digest →](09-phase-7-notifications-and-the-weekly-digest.md)

# Phase 6 — Web app (SvelteKit 3, themed per game)

**On this page:** [6.1 Routes](#61-routes) · [6.2 Server-side data access](#62-server-side-data-access) · [6.3 Theme system](#63-theme-system) · [6.4 Pages, in build order](#64-pages-in-build-order) · [6.5 Team Builder details](#65-team-builder-details) · [6.6 Pulls & Resources details](#66-pulls--resources-details) · [6.7 Accounts page: the HoYoLAB sign-in stepper](#67-accounts-page-the-hoyolab-sign-in-stepper) · [6.8 Calendar and iCal feed](#68-calendar-and-ical-feed) · [6.9 Settings](#69-settings) · [6.10 Responsive and accessible](#610-responsive-and-accessible) · [6.11 Database, Agents sorting and the agent page](#611-database-agents-sorting-and-the-agent-page) · [6.12 Per-game subdomains](#612-per-game-subdomains) · [6.13 Shared UI package and data layer](#613-shared-ui-package-and-data-layer) · [Done when](#done-when)

Phase 6 builds every screen from the mockup on top of the data and engine results that already exist. Pages read the database and `engine_cache`; forms write only user-owned rows (wishlist, goals, inventory, saved teams, settings, accounts) and ask the worker to recompute. Alerts settings arrive in [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) and AI panels in [Phase 9](11-phase-9-ai-assist.md), each added to these pages there.

## 6.1 Routes

```text
src/routes/
├─ +layout.svelte / +layout.server.ts   app shell, profile picker, theme by game
├─ +page.svelte                         hub: one card per game, check-in strip, alerts
├─ accounts/                            HoYoLAB sign-in stepper, UID fallback, gacha-log import
├─ settings/                            data sources + beta, profiles, automation
├─ [game]/
│  ├─ +layout.svelte / +layout.server.ts  game rail, theme tokens, 404 for unknown games
│  ├─ +page.svelte          Dashboard
│  ├─ today/                Daily checklist, notes, check-in, codes
│  ├─ roster/               Agents grid + filters, wanted/planned toggles
│  ├─ team/                 Team Builder
│  ├─ agent/[id]/           Agent detail + build score
│  ├─ endgame/              Shiyu + Deadly Assault teams and history
│  ├─ pulls/                Pity, odds table, plan simulator, resources
│  ├─ goals/                Goals + farming plan + inventory
│  ├─ calendar/             Gantt of banners and events, rerun predictor
│  ├─ tiers/                Free S-rank pick + tier list
│  └─ meta/                 Trends, my tier list, patch diff, beta view
└─ api/
   ├─ sync/[job]/+server.ts   POST → worker /run/:job
   └─ ical/[token]/+server.ts  calendar feed
```

`[game]` uses a param matcher (`src/params/game.ts`) that accepts only enabled game ids, so `/genshin/...` shows a “coming soon” page until its adapter exists ([Phase 10](15-phase-10-more-games.md)).

## 6.2 Server-side data access

Only `+page.server.ts` and `+layout.server.ts` files import `@gp/db`; Svelte components never do. Put shared queries in `src/lib/server/` (imported as `#lib/server/...`); SvelteKit refuses to bundle that folder into browser code, so database and secrets code cannot leak to the client.

```ts
// src/routes/[game]/team/+page.server.ts — Team Builder data: cached engine output + saved teams.
import { readCache, savedTeams } from '#lib/server/queries';
export async function load({ params, locals, url }) {
	const pool = url.searchParams.get('pool') === 'projected' ? 'projected' : 'owned';
	return {
		teams: await readCache(locals.profileId, params.game, `teams:${pool}`),
		saved: await savedTeams(locals.profileId, params.game),
		pool
	};
}
```

`locals.profileId` is set in `src/hooks.server.ts` from a cookie written by the profile picker (default: the first profile). [Phase 8](10-phase-8-app-sign-in-profiles-security.md) adds sign-in in front of this.

After any form action that changes inputs to the engine (roster edits, wishlist, rule approvals), call the worker's `POST /run/engine` so `engine_cache` refreshes, then `invalidateAll()` on the client. Add `engine` to the worker's on-demand job list for this.

## 6.3 Theme system

Each game gets an Akademiya-style skin: the same layout and components with different tokens and decoration.

1. `src/lib/themes/tokens.css` defines CSS custom properties per `[data-game="zzz"]` and so on: background, surface, ink, accent, accent ink, rarity colours, fonts and radius. Copy the values from the mockup's `T[...]` theme dictionaries in `gen.py`.
2. Tailwind v4 reads them through `@theme inline { --color-accent: var(--accent); ... }` so classes like `bg-accent` follow the active game.
3. `src/lib/themes/skins/<game>.svelte` holds the decoration only: ZZZ's tape-stripe headers and halftone background, Genshin's parchment frames, and so on. The `[game]` layout renders the skin behind the content.
4. Fonts are self-hosted from `static/fonts/` (no Google Fonts calls) and preloaded in the game layout.

Shared components live in `src/lib/ui/`: `Rail`, `Card`, `CharacterTile` (rarity frame, Mindscape pip, wanted/planned badges), `ProvenanceBadge` (OFFICIAL / OCR / EST / BETA from the provenance field), `FilterPanel`, `Gantt`, `OddsTable`, `ScoreBreakdown`. Use Svelte 5 runes (`$state`, `$derived`, `$props`) throughout.

## 6.4 Pages, in build order

Build each page fully, including its Done check, before the next one. Each uses only data that exists by now.

| # | Page | Reads | Writes |
| --- | --- | --- | --- |
| 1 | Agents (roster) | `characters`, `roster`, `wishlist`, `tiers` | wanted / planned / with-W-Engine toggles |
| 2 | Agent detail | the above + `kit`, builds, `material_costs`, engine cache | a goal for this agent |
| 3 | Team Builder | `engine_cache` teams, `saved_teams`, `rules` | saved teams, buddy, assignment |
| 4 | Endgame | `engine_cache` endgame picks, `endgame_runs`, `team_usage` | team assignment per stage |
| 5 | Pulls & Resources | `pulls`, banners, income, engine plan results | current currency and pity overrides, plan order |
| 6 | Goals & Farming | `goals`, `inventory`, farming plan | goals, inventory counts |
| 7 | Calendar | `banners`, `events`, `announcements` | none |
| 8 | Free S-Rank & Tiers | free-pick cache, `tiers` | none |
| 9 | Meta & Patch | `tiers` history, `team_usage`, beta rows | your own tier list |
| 10 | Today | notes cache, `checkins`, `codes`, events ending soon | checklist ticks (per day) |
| 11 | Dashboard | summaries of all the above | none |
| 12 | Hub | per-game dashboard summaries | none |
| 13 | Accounts | `accounts` | sign-in, gacha-log import |
| 14 | Settings | `source_health`, `jobs`, profiles | beta flag, profiles, check-in time, toggles |

## 6.5 Team Builder details

- **Slots:** three slots plus a buddy (Bangboo) slot. Picking agents calls `scoreTeam` through a small endpoint so the score and its `ScoreBreakdown` update live. The first slot shows the LEAD marker and the lead reason. “Auto-order” applies `orderTeam`.
- **All teams list:** the cached `allTeams` result for the chosen pool (owned or projected), sorted by score, with a minimum-score range slider (50–100), 10 per page, a “show clashes” toggle that reveals teams with anti-synergy and flags the clashing pair with its reason, and a badge on teams that use projected agents.
- **Saved teams:** saved with order; assigning a team to Shiyu side A/B or a Deadly Assault boss feeds the Endgame page.

## 6.6 Pulls & Resources details

- Pity and guarantee per channel from the gacha log, with an “override” field when there is no log.
- Odds table for 40–180 pulls (agent, agent + W-Engine), from `featuredOdds` (run in the browser: it is pure and fast).
- “Afford by”: pulls available by each banner's end date from the income list, each line with its provenance badge.
- Plan simulator: drag targets into order; results come from the cached simulator run, refreshed on change.

## 6.7 Accounts page: the HoYoLAB sign-in stepper

This is the UI for the [Phase 4](06-phase-4-hoyolab-sidecar.md) login session; form actions call the sidecar from the server, never from the browser.

1. **Credentials** — email and password form → action calls `/login/start`. The password is not stored or logged.
2. **Captcha** — when the reply is `captcha`, the page loads Geetest's `gt.js` from `https://static.geetest.com/static/js/gt.0.4.9.js` and calls `initGeetest({ gt, challenge, offline: false, new_captcha: true, product: 'bind' })`. On success, post `getValidate()` to the next action, which calls `/login/captcha`.
3. **Email code** — when the reply is `email_code`, show a six-digit input that posts to `/login/email-code`.
4. **Connected** — on `done`, the action calls `/accounts`, seals the cookies (`@gp/db/secrets`) and writes one account row per linked game, then triggers the `roster` job. The page lists linked games with last sync time.

Also on this page: **Enka UID fallback** (enter a UID; the worker reads the public showcase from `https://enka.network/api/zzz/uid/<uid>` for those agents only) and **gacha-log import** (paste the signal history URL; the server extracts `authkey` and runs the import).

## 6.8 Calendar and iCal feed

The Gantt draws banners and events across the current and next version. The rerun predictor lists agents whose last banner was longest ago, using banner history only (no guesses about announcements). `api/ical/[token]` serves the same data as an `.ics` file (write the few VEVENT lines by hand: `BEGIN:VEVENT`, `UID`, `DTSTART`, `DTEND`, `SUMMARY`, `URL`, `END:VEVENT`); the token is a random per-profile string from Settings so the URL can be added to Google or Apple Calendar without exposing the app.

## 6.9 Settings

- **Data sources:** `source_health` and last `jobs` run per source, a “sync now” button each, and the **beta data** toggle that writes `profiles.settings.beta` (the flag the beta sources already read since [Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md)).
- **Profiles:** add, rename and switch profiles; each has its own accounts, wishlist and goals.
- **Automation:** check-in time, auto-redeem codes, Mimo on/off. These write profile settings the [Phase 4](06-phase-4-hoyolab-sidecar.md) jobs read.

## 6.10 Responsive and accessible

The rail collapses to a bottom bar under 720 px. Every icon button has an `aria-label`, character tiles have the agent name as alt text, focus outlines stay visible, and colour is never the only signal (rarity also shows as a letter, clashes also show an icon and text).

## 6.11 Database, Agents sorting and the agent page

These three build on the tables from 2.6 and the builds and usage data from 5.13.

**Recommended agents for every item.** Add `recommendedFor(game, kind, itemId)` to `src/lib/server/queries.ts`. It inverts the `builds` table: for a W-Engine, every agent whose recommended list contains it, with its position in that list (#1, #2, …) and its share of endgame builds when zzz-build gives one; for a Drive Disc set, every agent that uses it as the 4-piece or 2-piece, with which. Sort by position, then by usage. Cache the whole inversion in `engine_cache` and rebuild it when the `static` job changes `builds`, so the Database pages never compute it per request.

**Database page.** Add routes `[game]/database/` (redirects to the first kind) and `[game]/database/[kind]/[[id]]`, with kinds `weapons`, `discs`, `bangboo` and `materials`. The left column lists items with search, rank and type filters (specialty for W-Engines, attribute for Bangboo); the right column shows the selected item:

- Header: icon, name, rank, specialty or type, where it comes from, and whether you own it (from the roster for W-Engines and Bangboo, from inventory for materials).
- Effect: for W-Engines a refinement selector R1–R5 that swaps the text; for disc sets the 2-piece and 4-piece text.
- Details: level 60 stats, or farming location and Battery cost for materials.
- Recommended for: the `recommendedFor` list, each row linking to the agent page. For materials, “needed by your goals” replaces it.

**Agents page: sorting and filters.** Extend the roster page with:

| Control | Options |
| --- | --- |
| Show | All, Owned, Not owned, Wanted |
| Sort | Newest (release order), Name, Rank, Tier, Mindscape, Attribute, Specialty, plus a reverse toggle; ties break by name |
| Filter | Attribute (including variants such as Auric Ink), Specialty, Rank (S/A), Faction; filters combine, and a “Clear filters” button resets them |

Keep the sort and filters in the URL query (`?sort=tier&spec=Anomaly`) so a view can be bookmarked, and remember the last one per profile in browser storage. Every card links to the agent page and shows the tier badge.

**Agent page, Akademiya-style.** Route `[game]/agent/[id]` gets a large header (portrait, name, attribute, specialty, rank, faction, tier, and your Mindscape, level, W-Engine, skill levels and build score when owned), then tabs:

| Tab | Shows |
| --- | --- |
| Summary | Role tags, W-Engines ranked with refinement and usage share, Drive Disc combinations with usage, main stats for discs 4–6, sub-stat priority, target stats, top teams from endgame usage (with a link into the Team Builder), Additional Ability status, build score |
| Ascension | Stats with a level selector, total promotion materials to level 60 |
| Skills | Each skill with its text at the selected level and your current level |
| Mindscapes | M1–M6 text, which you have, and each one's team gain from 5.7 |
| Your build | Equipped W-Engine and six discs from HoYoLAB, and the build score breakdown from 5.13 with the biggest improvement |

The tab lives in the URL hash so links can open a tab directly. Every W-Engine and disc set on the page links to its Database entry.

Done-when additions: the Database shows every W-Engine and disc set from the last sync with a non-empty “Recommended for” list wherever a build uses it, sorting the Agents page by Tier puts T0 agents first, and each agent page tab renders for an owned and a not-owned agent.

## 6.12 Per-game subdomains

Each game gets its own host on one root domain, and pages shared by every game stay on the bare root. The `[game]` routes from 6.1 do not change: a `reroute` hook maps the host onto the path, so the address bar shows `zzz.gacha-db.moe/team` while SvelteKit serves `/zzz/team`. With `PUBLIC_ROOT_DOMAIN` unset the app keeps path URLs (`/zzz/team`), which is also how plain `localhost` development works.

| Host | Serves |
| --- | --- |
| `gacha-db.moe` | Hub, Accounts, Settings, Admin, sign-in, `api/` |
| `zzz.gacha-db.moe` | `zzz` |
| `gi.gacha-db.moe` | `genshin` |
| `hsr.gacha-db.moe` | `hsr` |
| `ae.gacha-db.moe` | `endfield` |
| `wuwa.gacha-db.moe` | `wuwa` |
| `sp.gacha-db.moe` | `silverpalace` |

The short subdomains live in one table, so game ids stay as `GameId` defines them ([1.1](03-phase-1-database-and-core-types.md#11-core-types--packagescoresrcindexts)). Disabled games still get their subdomain: the 6.1 param matcher shows the “coming soon” page there.

**Host helpers.** `src/lib/hosts.ts` runs on server and client:

```ts
// Per-game subdomains: zzz.<root>/team is served by the /zzz/team route.
// PUBLIC_ROOT_DOMAIN unset → plain path URLs (/zzz/team), as in local development.
import { env } from '$env/dynamic/public';
import type { GameId } from '@gp/core';

/** Subdomain → game id. The only place the short names appear. */
export const SUBDOMAINS: Record<string, GameId> = {
	zzz: 'zzz', gi: 'genshin', hsr: 'hsr', ae: 'endfield', wuwa: 'wuwa', sp: 'silverpalace'
};
const SUB_OF = Object.fromEntries(Object.entries(SUBDOMAINS).map(([sub, game]) => [game, sub])) as Record<GameId, string>;

/** e.g. 'gacha-db.moe', or 'localhost:5173' to try subdomains in development. */
export const rootDomain = () => env.PUBLIC_ROOT_DOMAIN || '';
const hostname = (host: string) => host.split(':')[0]!;
const scheme = () => (hostname(rootDomain()) === 'localhost' ? 'http' : 'https');

/** The game a host belongs to, or null for the bare root (and for any host when subdomains are off). */
export function gameFromHost(host: string): GameId | null {
	const root = hostname(rootDomain());
	const h = hostname(host);
	if (!root || !h.endsWith(`.${root}`)) return null;
	return SUBDOMAINS[h.slice(0, -root.length - 1)] ?? null;
}

/** Link to a page of a game: absolute on its subdomain when subdomains are on, else /<game><path>. */
export function gameUrl(game: GameId, path = '/'): string {
	return rootDomain() ? `${scheme()}://${SUB_OF[game]}.${rootDomain()}${path}` : `/${game}${path === '/' ? '' : path}`;
}

/** Link to a shared page (Accounts, Settings, Admin, the hub). */
export const rootUrl = (path = '/') => (rootDomain() ? `${scheme()}://${rootDomain()}${path}` : path);
```

**Reroute.** `src/hooks.ts` (the universal hooks file, so it also runs for client-side navigation):

```ts
// Serves zzz.<root>/team from the /zzz/team route. The URL in the address bar is left unchanged.
import type { Reroute } from '@sveltejs/kit/hooks';
import { gameFromHost } from '#lib/hosts';

export const reroute: Reroute = ({ url }) => {
	const game = gameFromHost(url.host);
	if (game && !url.pathname.startsWith('/api/')) return `/${game}${url.pathname === '/' ? '' : url.pathname}`;
};
```

**Redirects.** In `hooks.server.ts`, before the page loads, send a request to its proper host with a 308 (method and body kept):

1. A game host asked for another game's path (`gi.gacha-db.moe/zzz/team`) → `gameUrl('zzz', '/team')`.
2. A game host asked for a shared page (`/accounts`, `/settings`, `/admin`, `/login`) → `rootUrl(path)`.
3. The bare root asked for a game path (`gacha-db.moe/zzz/team`, old bookmarks included) → `gameUrl('zzz', '/team')`.

`/api/...` answers on every host, so the iCal feed and worker callbacks keep their URLs.

**Links.** Links inside one game are plain paths (`/team`); the reroute adds the prefix. Every link that crosses games or reaches a shared page goes through `gameUrl` / `rootUrl`: the hub cards, the game switcher in the rail, links to Accounts and Settings, and the iCal subscription URL ([6.8](#68-calendar-and-ical-feed)). `goto()` and `<a>` both accept the absolute URLs; SvelteKit does a full page load when the host changes.

**Per-game look.** `[game]/+layout.svelte` already picks the game's theme ([6.3](#63-theme-system)); have it also set `<title>` (“Team Builder · ZZZ”) and the favicon from the game, so tabs for different games are easy to tell apart.

**Form posts.** SvelteKit rejects a form post whose origin differs from the URL it thinks it is serving ([8.1](10-phase-8-app-sign-in-profiles-security.md#81-threat-model-in-one-table)). adapter-node's `ORIGIN` names one address, so with subdomains leave it unset and let the proxy say which host was asked for: `PROTOCOL_HEADER=x-forwarded-proto` and `HOST_HEADER=x-forwarded-host` ([12.1](17-phase-12-containers-ci-releases-and-unraid.md#121-web-image--dockerwebdockerfile), [12.7](17-phase-12-containers-ci-releases-and-unraid.md#127-https-and-remote-access)). In development no proxy is involved and the dev server sees the real host, so nothing is needed.

**Trying it locally.** Browsers send `*.localhost` to your own machine and Vite accepts those hosts by default, so set `PUBLIC_ROOT_DOMAIN=localhost:5173` and open `http://zzz.localhost:5173/team`.

Tests: `gameFromHost` and `gameUrl` with and without a root domain (port kept, unknown subdomain → null, `localhost` → http), and each of the three redirects.

## 6.13 Shared UI package and data layer

Build the screens so the same components can later render from a local copy of your data: the offline mode of the desktop and mobile apps (12B) reuses them unchanged. Two rules make that possible: page components take plain view models, and the code that turns stored rows into view models reads through an interface instead of importing `@gp/db`.

1. Create `packages/ui` (`@gp/ui`, a Svelte library depending on `@gp/core` and `@gp/engine`) and keep the components from 6.3 there instead of `apps/web/src/lib/ui/`. Add one page component per data screen: `DashboardPage`, `RosterPage`, `AgentPage`, `TeamPage`, `PullsPage`, `DatabasePage`, `SearchResults`. Route files in `apps/web` only load data and render these.
2. Define the reader every view builder uses, in `packages/ui/src/data/reader.ts`:

```ts
// The data the shared screens need, wherever it is stored. apps/web implements it over the server's
// SQLite (Drizzle); the native apps' offline mode (12B.7) implements it over their local copy.
import type { Banner, Character, GameId, PairRule, UsageRow, Weapon } from '@gp/core';

export interface GameReader {
	game: GameId;
	characters(): Promise<Character[]>;
	weapons(): Promise<Weapon[]>;
	banners(): Promise<Banner[]>;
	tiers(): Promise<Record<string, string>>; // character id → tier
	usage(): Promise<UsageRow[]>;
	rules(): Promise<PairRule[]>; // approved rules only
	roster(): Promise<RosterRow[]>;
	wishlist(): Promise<WishRow[]>;
	account(): Promise<AccountState | null>; // currency, pity, last HoYoLAB sync
	teams(pool: 'owned' | 'projected'): Promise<TeamList>; // server: engine_cache; offline: runs the engine
	syncedAt(): Promise<string>; // shown as “data from …” when offline
}
```

3. Add `RosterRow`, `WishRow`, `AccountState` and `TeamList` to `@gp/core` next to `UsageRow` ([1.1](03-phase-1-database-and-core-types.md#11-core-types--packagescoresrcindexts)), as plain types without Drizzle.
4. Write the view builders as functions of a reader in `packages/ui/src/data/views.ts`: `dashboardView(reader)`, `rosterView(reader)`, `agentView(reader, id)`, and so on. In `apps/web`, `src/lib/server/reader.ts` implements `GameReader` over Drizzle for one profile, and each `+page.server.ts` becomes `return dashboardView(serverReader(locals.profileId, params.game))`.
5. Screens that only make sense with the server (Accounts, Settings, Admin, Ask, News, Calendar export) stay in `apps/web`.

Nothing in `@gp/ui` may import `@gp/db`, `#lib/server/…` or private environment variables. Add `scripts/check-ui-imports.ts` to CI: it fails the build if any file under `packages/ui` does.

## Done when

- [ ] Every page in 6.4 renders with your real data and matches the mockup's layout and ZZZ theme.
- [ ] Signing in through the Accounts stepper with a real captcha creates the account and fills the roster.
- [ ] Changing a wishlist toggle refreshes the Team Builder's projected list within a few seconds.
- [ ] The iCal URL imports into a calendar app.
- [ ] With `PUBLIC_ROOT_DOMAIN=localhost:5173`, `zzz.localhost:5173/team` opens the Team Builder, `gi.localhost:5173` shows Genshin's coming-soon page, `localhost:5173/zzz/team` redirects to the ZZZ host, and a form post succeeds on a game subdomain and on the root.
- [ ] `bun run --filter '@gp/web' check` and `build` pass.

---

[← Phase 5 — The engine (teams, odds, plans, farming)](07-phase-5-the-engine.md) · [Contents](README.md) · [Phase 7 — Notifications and the weekly digest →](09-phase-7-notifications-and-the-weekly-digest.md)
