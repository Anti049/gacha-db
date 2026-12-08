[← Phase 1 — Database and core types](03-phase-1-database-and-core-types.md) · [Contents](README.md) · [Phase 3 — Worker and scheduler →](05-phase-3-worker-and-scheduler.md)

# Phase 2 — Sync pipeline and the ZZZ adapters

**On this page:** [2.1 The pipeline](#21-the-pipeline) · [2.2 Polite HTTP client — `packages/http/src/index.ts`](#22-polite-http-client--packageshttpsrcindexts) · [2.3 The adapter contract — `packages/core/src/adapter.ts`](#23-the-adapter-contract--packagescoresrcadapterts) · [2.4 ZZZ adapter config — `packages/adapters/zzz/src/index.ts`](#24-zzz-adapter-config--packagesadapterszzzsrcindexts) · [2.5 Source: Enka store (agents, W-Engines, icons)](#25-source-enka-store-agents-w-engines-icons) · [2.6 Source: HoYoWiki (faction, Additional Ability, kit text)](#26-source-hoyowiki-faction-additional-ability-kit-text) · [2.7 Source: HoYoLAB news (banners, events, announcements)](#27-source-hoyolab-news-banners-events-announcements) · [2.8 Source: zzz-build (tiers, teams, endgame usage, events, builds)](#28-source-zzz-build-tiers-teams-endgame-usage-events-builds) · [2.9 Sources: redemption codes](#29-sources-redemption-codes) · [2.10 OCR for reward images](#210-ocr-for-reward-images) · [2.11 Beta data (opt-in)](#211-beta-data-opt-in) · [2.12 Merge and emit — `apps/worker/src/sync.ts`](#212-merge-and-emit--appsworkersrcsyncts) · [2.13 A command to run it all](#213-a-command-to-run-it-all) · [Done when](#done-when)

Phase 2 builds the code that fills the database by itself: a polite HTTP client, a five-stage pipeline, and one source module per ZZZ data source. At the end, one command loads every agent, W-Engine, banner, event, tier, team and code with no typing.

## 2.1 The pipeline

Every source goes through the same five stages. Keeping them separate means a parser bug never loses data: the raw response is already saved, and you can re-run normalise later.

1. **Fetch** — download through `@gp/http` (rate-limited, cached, with retries).
2. **Snapshot** — hash the raw body (SHA-256) and store it gzipped in `snapshots` only when the hash changed.
3. **Normalise** — parse into `@gp/core` records, each with a `Provenance`.
4. **Merge** — combine records from several sources by field precedence ([2.4](#24-zzz-adapter-config--packagesadapterszzzsrcindexts)) and upsert.
5. **Derive and emit** — compute what changed (new agent, banner announced, event ending) and write `domain_events` rows for the notifier and engine.

## 2.2 Polite HTTP client — `packages/http/src/index.ts`

```ts
// One fetch wrapper for every source: per-host rate limits, a clear user agent, ETag caching,
// timeouts and retries with backoff. Sources never call fetch() directly.
const UA = 'GachaPlanner/1.0 (self-hosted; +https://github.com/<you>/gacha-planner)';
const lastHit = new Map<string, number>();
const etags = new Map<string, { etag: string; body: string }>();

export interface GetOptions { minGapMs?: number; headers?: Record<string, string>; method?: 'GET' | 'POST'; body?: unknown; }

export async function getText(url: string, o: GetOptions = {}): Promise<string> {
	const host = new URL(url).host;
	// Wait so we never hit one host more often than minGapMs (default 1.5 s).
	const gap = o.minGapMs ?? 1500;
	const wait = (lastHit.get(host) ?? 0) + gap - Date.now();
	if (wait > 0) await Bun.sleep(wait);

	for (let attempt = 0; attempt < 4; attempt++) {
		lastHit.set(host, Date.now());
		const cached = etags.get(url);
		const res = await fetch(url, {
			method: o.method ?? 'GET',
			headers: { 'user-agent': UA, ...(cached ? { 'if-none-match': cached.etag } : {}),
				...(o.body ? { 'content-type': 'application/json' } : {}), ...o.headers },
			body: o.body ? JSON.stringify(o.body) : undefined,
			signal: AbortSignal.timeout(20_000)
		});
		if (res.status === 304 && cached) return cached.body;
		if (res.ok) {
			const body = await res.text();
			const etag = res.headers.get('etag');
			if (etag) etags.set(url, { etag, body });
			return body;
		}
		// 4xx other than 429 will not fix itself: fail now so source health shows it.
		if (res.status !== 429 && res.status < 500) throw new HttpError(url, res.status);
		await Bun.sleep(2 ** attempt * 2000);
	}
	throw new HttpError(url, 0);
}

export const getJson = async <T>(url: string, o?: GetOptions) => JSON.parse(await getText(url, o)) as T;
export class HttpError extends Error {
	constructor(public url: string, public status: number) { super(`HTTP ${status} for ${url}`); }
}
```

## 2.3 The adapter contract — `packages/core/src/adapter.ts`

```ts
// What every game adapter provides. The worker only talks to this interface,
// so adding a game (Phase 10) never touches the worker or the engine.
import type { GameId, Character, Weapon, Banner, GameEvent, Provenance } from './index';

export interface SourceResult<T> { records: T[]; raw: { key: string; body: string }[]; }

export interface Source<T> {
	id: string; // 'enka-store', 'hoyowiki', ...
	cadence: string; // cron expression, used by the scheduler (Phase 3)
	beta?: boolean; // only runs when the profile opts into beta data
	run(ctx: { since?: string }): Promise<SourceResult<T>>;
}

export interface GameAdapter {
	game: GameId;
	labels: { character: string; weapon: string; rank: string; currency: string; ticket: string };
	pity: { character: PityRules; weapon: PityRules };
	sources: {
		characters: Source<Character>[];
		weapons: Source<Weapon>[];
		banners: Source<Banner>[];
		events: Source<GameEvent>[];
		meta: Source<unknown>[]; // tiers, team usage, builds
		codes: Source<{ code: string; rewards: string; provenance: Provenance }>[];
	};
	/** Which source wins for each field; first in the list wins when both have a value. */
	precedence: Record<string, string[]>;
}

export interface PityRules {
	baseRate: number; softStart: number; softStep: number; hard: number;
	featuredChance: number; guaranteeAfterLoss: boolean;
}
```

## 2.4 ZZZ adapter config — `packages/adapters/zzz/src/index.ts`

```ts
// Zenless Zone Zero adapter. Rates are the published ones: 0.6% S-rank Agent, soft pity from pull 74,
// hard pity 90, 50/50; W-Engine 1%, soft pity from 64, hard 80, 75/25.
export const zzz: GameAdapter = {
	game: 'zzz',
	labels: { character: 'Agent', weapon: 'W-Engine', rank: 'Mindscape', currency: 'Polychrome', ticket: 'Encrypted Master Tape' },
	pity: {
		character: { baseRate: 0.006, softStart: 74, softStep: 0.06, hard: 90, featuredChance: 0.5, guaranteeAfterLoss: true },
		weapon: { baseRate: 0.01, softStart: 64, softStep: 0.07, hard: 80, featuredChance: 0.75, guaranteeAfterLoss: true }
	},
	sources: { characters: [enkaAvatars, hoyowikiAgents], weapons: [enkaWeapons], banners: [hoyolabNews],
		events: [hoyolabNews, zzzBuildEvents], meta: [zzzBuildTiers, zzzBuildTeams, zzzBuildEndgame], codes: [hoyoCodes, enneadCodes] },
	precedence: {
		name: ['hoyowiki', 'enka-store'],
		faction: ['hoyowiki'],
		additionalAbility: ['hoyowiki'],
		iconUrl: ['enka-store'],
		role: ['enka-store', 'hoyowiki'],
		currencyAmount: ['hoyolab-news', 'ocr', 'zzz-build', 'estimate']
	}
};
```

The soft-pity step for W-Engines is an estimate; record it as such and let the gacha-log calibration in [Phase 5](07-phase-5-the-engine.md) refine it from your own pulls.

Build this file in order: create it now with every `sources` list empty (`characters: []`, and so on), then add each source to its list as you finish it in 2.5–2.9. It type-checks at every step.

## 2.5 Source: Enka store (agents, W-Engines, icons)

Enka publishes static game data as JSON on GitHub. No key, no rate limit beyond GitHub's.

| File | URL |
| --- | --- |
| Agents | `https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/avatars.json` |
| W-Engines | `https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/weapons.json` |
| Names | `https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/locs.json` |

`avatars.json` is an object keyed by agent id. Each entry has a name hash (look it up in `locs.json` under `en`), rarity, `ProfessionType` (specialty), `ElementTypes`, and an image path. Icons are served from `https://enka.network` + the path; download each once into `DATA_DIR/icons/` and serve them yourself so the UI never depends on Enka being up.

```ts
// Enka avatars → Character records. Enka is the backbone: it lists every released agent quickly after a patch.
export const enkaAvatars: Source<Character> = {
	id: 'enka-store', cadence: '0 4 * * *',
	async run() {
		const base = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/';
		const [avatarsRaw, locsRaw] = [await getText(base + 'avatars.json'), await getText(base + 'locs.json')];
		const avatars = JSON.parse(avatarsRaw) as Record<string, EnkaAvatar>;
		const en = (JSON.parse(locsRaw) as Record<string, Record<string, string>>).en ?? {};
		const prov = { source: 'enka-store', fetchedAt: new Date().toISOString(), confidence: 'official' as const };
		const records = Object.entries(avatars).map(([id, a]) => ({
			game: 'zzz' as const, id, name: en[a.Name] ?? a.Name,
			rarity: a.Rarity === 4 ? 'S' : 'A', // Enka uses 4 for S rank and 3 for A rank
			role: PROFESSION[a.ProfessionType] ?? a.ProfessionType,
			attribute: ELEMENT[a.ElementTypes[0]] ?? a.ElementTypes[0],
			iconUrl: a.Image, released: true, provenance: prov
		}));
		return { records, raw: [{ key: 'avatars', body: avatarsRaw }, { key: 'locs', body: locsRaw }] };
	}
};
```

Before writing `PROFESSION` and `ELEMENT`, open `avatars.json` and list the distinct values actually present; map each to the in-game word (Attack, Stun, Anomaly, Support, Defense, Rupture; Physical, Fire, Ice, Electric, Ether, plus variants). Log and skip any value you have no mapping for, and raise a `source_health` warning so a new specialty in a future patch is noticed rather than mislabelled. Write a test that loads a saved snapshot and checks three known agents.

## 2.6 Source: HoYoWiki (faction, Additional Ability, kit text)

HoYoLAB's wiki has the official faction and each agent's Additional Ability condition, which the team builder needs.

**List** (POST, paginate until a page returns fewer than 30):

```text
POST https://sg-wiki-api.hoyolab.com/hoyowiki/zzz/wapi/get_entry_page_list
headers: x-rpc-wiki_app: zzz · x-rpc-language: en-us · referer: https://wiki.hoyolab.com/
body:    {"filters":[],"menu_id":"8","page_num":1,"page_size":30,"use_es":true}
```

Menu 8 is Agents. Each list item has `entry_page_id`, `name` and `filter_values` (specialty, attribute, faction, rarity).

**Detail** (GET, one per agent; only fetch when the list item's `modified_at` changed):

```text
GET https://sg-wiki-api-static.hoyolab.com/hoyowiki/zzz/wapi/entry_page?entry_page_id=<id>
same headers
```

The response's `modules` array holds named components. Read `baseInfo` for Faction, and the `agent_talent` module's Core Skill entry whose title is “Additional Ability”. The text is HTML: strip tags with a small sanitiser and store it in `characters.kit.additionalAbility`. HoYoWiki names are matched to Enka ids by normalised name (lowercase, strip punctuation); write unmatched names to a log for review instead of guessing.

**Bangboo and W-Engine details.** The wiki has separate menus for Bangboo and W-Engines: their menu ids are 15 (Bangboo) and 11 (W-Engines), and `GET https://sg-wiki-api.hoyolab.com/hoyowiki/zzz/wapi/get_menus` with the same headers lists every menu. Add them to the same list-and-detail code. Store Bangboo in a new `bangboos` table (game, id, name, rarity, skill text, provenance; add it to the schema now and migrate), and W-Engine passive text in `weapons`. The team builder's buddy slot ([Phase 6](08-phase-6-web-app.md)) reads these.

**Everything else the Database page shows ([Phase 6](08-phase-6-web-app.md)).** Use the same list-and-detail code for the remaining item menus. The menu ids are W-Engines 11, Drives 12, Enemies 13 (boss entries carry Weakness and Resistance), Upgrade Materials 14 and Bangboo 15. Some field labels come back in German even with `en-us`, so match fields by their position or id, not their label. W-Engine effect text lists all five refinement values inline (“16% / 17.5% / 19% / 20.5% / 22%”); split them into R1–R5:

| Item | Store in | Fields to keep |
| --- | --- | --- |
| W-Engines | `weapons` (extend) | base and advanced stat per level (1–60), effect text per refinement R1–R5 as a json array, flavor text, how it is obtained (signal search, battle pass, event) |
| Drive Disc sets | new `disc_sets` table | id, name, 2-piece text, 4-piece text, where to farm, icon, provenance |
| Materials | `materials` (from 5.10; create it now if you build this first) | name, rarity, kind (agent, skill, W-Engine, event currency), where to get it, icon |
| Agent kits | `characters.kit` (extend) | skill names and per-level text and multipliers, Mindscape 1–6 text, stat curve per level, promotion costs |

Add the new tables now (generate and migrate) and test each parser against a saved response. Skill and Mindscape text often contains HoYoWiki's own markup for numbers and colours: keep the numbers, strip the markup, and store a plain version plus one with simple `<b>` highlights for the UI.

## 2.7 Source: HoYoLAB news (banners, events, announcements)

All official notices for ZZZ (game id 8) come from one list endpoint. `type` 1 = notices, 2 = events, 3 = info.

```text
GET https://bbs-api-os.hoyolab.com/community/post/wapi/getNewsList?gids=8&page_size=20&type=1
header: x-rpc-language: en-us
GET https://bbs-api-os.hoyolab.com/community/post/wapi/getPostFull?post_id=<id>&read=1
```

For each new post id, fetch the full post, keep `subject` and `created_at`, then classify by subject with regular expressions you keep in one file (`patterns.ts`), each with a test using a real past subject:

| Subject pattern | Becomes |
| --- | --- |
| `Limited-Time Channels` / `Exclusive Channel` | Banner records (parse the body, below) |
| `Agent .* Coming Soon` / new-agent teasers | Announcement → `character.announced` event |
| `Version \d+\.\d+ Update` / `Preload` / `Maintenance` | Version and update-time records (fills banner `startAt`) |
| Event posts (type 2) | GameEvent records with dates and reward text |

**Parsing a channel notice.** `getPostFull` returns `post.structured_content`, a JSON string of Quill-style inserts. Join the inserts into lines, then read blocks that start with a channel name and contain the date line and the featured S-rank and A-rank names. Dates come as `YYYY/MM/DD HH:mm:ss` in server time, or “After the Version X.Y update”: store `startAt = null` until the update notice gives the time, then fill it. Times in these notices are server time (America server = UTC−5); convert to UTC with an explicit offset per server and test it.

**Pull currency from events.** Event posts list rewards as text (“Polychrome ×300”). Extract with a regex into `currencyAmount` with confidence `official`. When the amount only appears in the banner image, the OCR job ([2.10](#210-ocr-for-reward-images)) fills it with confidence `ocr`.

## 2.8 Source: zzz-build (tiers, teams, endgame usage, events, builds)

Prydwen's pages render client-side and refuse non-browser requests (verified: HTTP 403), so the meta comes from zzz-build, whose pages embed the data as JSON-LD (`<script type="application/ld+json">`). Fetch each page, pull out every JSON-LD block, and read the structured lists.

| Page | Gives |
| --- | --- |
| `/tier-list` | Tier per agent and role |
| `/best-teams` | Recommended trios per main DPS |
| `/shiyu-defense`, `/deadly-assault` | Team usage and scores per stage for the current cycle |
| `/events` | Current and upcoming events, end dates, rewards |
| `/agents/<slug>/build`, `/agents/<slug>/materials` | Recommended W-Engines, Drive Discs, stats, level-up materials |

Store tiers with `confidence: 'community'` and an `asOf` date so the Meta page can diff them. Respect the site: one request every 3 seconds, a daily cadence for builds, and a 6-hour cadence for usage. Write the parser against saved HTML files in `packages/adapters/zzz/test/fixtures/` so layout changes show up as failing tests, not silent bad data.

Prydwen stays in the source list as an optional, off-by-default source that uses a headless browser (Playwright) if you choose to enable it later. Keep it off until you have checked its terms of use.

## 2.9 Sources: redemption codes

| Source | URL | Notes |
| --- | --- | --- |
| hoyo-codes | `https://hoyo-codes.seria.moe/codes?game=nap` | Primary |
| ennead | `https://api.ennead.cc/mihoyo/zenless/codes` | Fallback; also lists inactive codes |

Merge by code. A code missing from both for two runs is marked expired. New codes emit `code.new`, which the auto-redeem job ([Phase 4](06-phase-4-hoyolab-sidecar.md)) and the alerts ([Phase 7](09-phase-7-notifications-and-the-weekly-digest.md)) consume.

## 2.10 OCR for reward images

Some event rewards appear only in the event banner art. The worker crops the bottom-right reward box, scales it 4×, inverts and thresholds it, then runs Tesseract on it:

```bash
tesseract crop.png - --psm 11 -c tessedit_char_whitelist=0123456789x×
```

In Bun, run it with `Bun.spawn(['tesseract', path, '-', '--psm', '11'])` and parse numbers after an `x`. Use `sharp` (`bun add sharp`) for the crop, scale, invert and threshold. Results get confidence `ocr` and show the OCR badge; a merged official value always wins.

## 2.11 Beta data (opt-in)

Beta sources (Gachabase pages for the next version) produce records with `confidence: 'beta'` into separate rows keyed by version. They run only when the profile's settings.beta flag is true (set it in the database for now; [Phase 6](08-phase-6-web-app.md) adds the Settings toggle that writes the same flag), and the UI shows a BETA badge and a “may change” note on every value they touch. Live data never reads from them.

## 2.12 Merge and emit — `apps/worker/src/sync.ts`

```ts
// Runs one source end-to-end: fetch → snapshot → normalise → merge → emit.
export async function runSource<T extends { id: string }>(game: GameAdapter, kind: keyof GameAdapter['sources'], src: Source<T>) {
	const job = await startJob(`${game.game}:${src.id}`);
	try {
		const { records, raw } = await src.run({});
		for (const r of raw) await saveSnapshot(src.id, r.key, r.body); // no-op when unchanged
		const before = await loadExisting(game.game, kind);
		const merged = mergeByPrecedence(before, records, game.precedence);
		await upsert(kind, merged);
		await emitDiff(game.game, kind, before, merged); // writes domain_events
		await markHealthy(src.id);
		await finishJob(job, { count: records.length });
	} catch (e) {
		await markUnhealthy(src.id, e); // last good data stays in place
		await finishJob(job, undefined, e);
	}
}
```

Write the helpers it uses first, in `apps/worker/src/store.ts`. They only touch [Phase 1](03-phase-1-database-and-core-types.md) tables:

```ts
// Persistence helpers for the pipeline. Everything here reads or writes Phase 1 tables only.
import { db, t } from '@gp/db';
import { and, eq } from 'drizzle-orm';
import { gzipSync } from 'node:zlib';

const now = () => new Date().toISOString();

/** Records a job run; finishJob closes it with stats or an error. */
export async function startJob(name: string) {
	const [row] = await db.insert(t.jobs).values({ name, startedAt: now(), status: 'running' }).returning();
	return row!.id;
}
export async function finishJob(id: number, stats?: unknown, err?: unknown) {
	await db.update(t.jobs).set({ finishedAt: now(), status: err ? 'error' : 'ok', error: err ? String(err) : null, stats })
		.where(eq(t.jobs.id, id));
}

/** Stores the raw body only when its hash is new (the unique index makes repeats a no-op). */
export async function saveSnapshot(source: string, key: string, body: string) {
	const sha256 = new Bun.CryptoHasher('sha256').update(body).digest('hex');
	await db.insert(t.snapshots).values({ source, key, fetchedAt: now(), sha256, body: gzipSync(body) }).onConflictDoNothing();
}

/** Source health drives the Settings → Data sources table. */
export const markHealthy = (source: string) =>
	db.insert(t.sourceHealth).values({ source, lastOk: now(), status: 'ok' })
		.onConflictDoUpdate({ target: t.sourceHealth.source, set: { lastOk: now(), status: 'ok' } });
export const markUnhealthy = (source: string, e: unknown) =>
	db.insert(t.sourceHealth).values({ source, lastError: String(e), lastErrorAt: now(), status: 'degraded' })
		.onConflictDoUpdate({ target: t.sourceHealth.source, set: { lastError: String(e), lastErrorAt: now(), status: 'degraded' } });

/** Appends a domain event; Phase 3's event loop is what later drains these. */
export const emit = (type: string, payload: unknown) =>
	db.insert(t.domainEvents).values({ type, payload, createdAt: now() });
```

Then, in `apps/worker/src/merge.ts`:

- `loadExisting(game, kind)` selects all rows of that table for the game, keyed by id.
- `mergeByPrecedence(before, incoming, precedence)` starts from the existing row; for each field, it takes the incoming value when the incoming record's `provenance.source` ranks at or above the source that set the current value (the `precedence` list, first wins; fields not listed take the newest non-empty value). It keeps one provenance per record: the highest-ranked source that contributed.
- `upsert(kind, rows)` does `insert … onConflictDoUpdate` on the table's primary key inside one transaction.
- `emitDiff(game, kind, before, after)` compares the two maps and calls `emit()` with the event types in the table below.

Write a unit test for `mergeByPrecedence` with two sources that disagree on `name` and `faction` before wiring anything else.

`emitDiff` produces these event types, which later phases consume:

| Event | When |
| --- | --- |
| `character.new` | A character id appears for the first time |
| `character.announced` | An announcement names an unreleased or rerunning character |
| `banner.scheduled` | A banner record is created |
| `banner.live` / `banner.ending` | Banner start passes / 48 h before end (emitted by a timer job) |
| `event.new` / `event.ending` | Same, for events |
| `meta.changed` | A tier moves or a usage figure changes by more than 2 points |
| `code.new` / `code.expired` | Code list changes |
| `version.update` | A version update notice is parsed |

## 2.13 A command to run it all

`apps/worker/src/cli.ts` with `bun apps/worker/src/cli.ts sync zzz` runs every ZZZ source once in dependency order: Enka → HoYoWiki → news → zzz-build → codes.

## Done when

- [ ] `sync zzz` fills `characters` with every released agent, including the 3.4 agents, each with faction and Additional Ability text.
- [ ] `banners` shows the current and next phase channels with correct UTC dates.
- [ ] `tiers`, `team_usage` and `codes` have rows, each with provenance.
- [ ] Running `sync zzz` twice creates no new snapshots and no duplicate events.
- [ ] Every parser has a fixture test, and a broken fixture fails CI.

---

[← Phase 1 — Database and core types](03-phase-1-database-and-core-types.md) · [Contents](README.md) · [Phase 3 — Worker and scheduler →](05-phase-3-worker-and-scheduler.md)
