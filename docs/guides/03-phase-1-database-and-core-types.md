[← Phase 0 — Repository and monorepo setup](02-phase-0-repository-and-monorepo-setup.md) · [Contents](README.md) · [Phase 2 — Sync pipeline and the ZZZ adapters →](04-phase-2-sync-pipeline-and-the-zzz.md)

# Phase 1 — Database and core types

**On this page:** [1.1 Core types — `packages/core/src/index.ts`](#11-core-types--packagescoresrcindexts) · [1.2 Install Drizzle](#12-install-drizzle) · [1.3 Schema — `packages/db/src/schema.ts`](#13-schema--packagesdbsrcschemats) · [1.4 Connection — `packages/db/src/index.ts`](#14-connection--packagesdbsrcindexts) · [1.5 Migrations](#15-migrations) · [1.6 Seed a profile](#16-seed-a-profile) · [Done when](#done-when)

Phase 1 defines the shared domain types and a SQLite schema (via Drizzle) that every later phase writes to; nothing fetches data yet.

## 1.1 Core types — `packages/core/src/index.ts`

```ts
// Game-neutral domain types shared by adapters, engine, worker and web.
// Game-specific words ("Agent", "Resonator", "Mindscape") live in each adapter's config, not here.

export type GameId = 'zzz' | 'genshin' | 'hsr' | 'wuwa' | 'endfield' | 'silverpalace';

/** How much to trust a value. The UI shows this as OFFICIAL / OCR / EST / BETA badges. */
export type Confidence = 'official' | 'community' | 'ocr' | 'estimate' | 'beta' | 'user';

/** Attached to every synced record so we always know where a value came from. */
export interface Provenance {
	source: string; // e.g. 'enka-store', 'hoyowiki', 'hoyolab-news', 'zzz-build'
	fetchedAt: string; // ISO timestamp
	confidence: Confidence;
	url?: string;
}

export interface Character {
	game: GameId;
	id: string; // the game's own id as a string (Enka avatar id for ZZZ, e.g. '1601')
	name: string;
	rarity: 'S' | 'A' | '5' | '4' | '6';
	role: string; // ZZZ specialty: Attack, Stun, Anomaly, Support, Defense, Rupture, Armorer
	attribute: string; // base attribute (Fire), after mapping variants
	attributeVariant?: string; // e.g. 'Genesis Flare', 'Frost', 'Auric Ink', 'Honed Edge'
	faction?: string;
	iconUrl?: string;
	released: boolean; // false for announced-but-unreleased (e.g. Cecilia, Hugie in Dec 2026)
	provenance: Provenance;
}

export interface Weapon {
	game: GameId;
	id: string;
	name: string;
	rarity: string;
	role: string;
	signatureFor?: string; // character id
	iconUrl?: string;
	provenance: Provenance;
}

export type BannerKind = 'character' | 'weapon' | 'standard';

export interface Banner {
	game: GameId;
	id: string; // stable: `${version}:${channelName}`
	channelName: string; // "Burning Night Into Day"
	kind: BannerKind;
	featuredIds: string[]; // character or weapon ids
	featuredA: string[]; // rate-up A ranks, when stated
	startAt: string | null; // null = "after the version update" until the update date is known
	endAt: string;
	isRerun: boolean;
	version: string;
	provenance: Provenance;
}

export interface GameEvent {
	game: GameId;
	id: string;
	name: string;
	startAt: string | null;
	endAt: string;
	requirements?: string;
	rewardTypes: string[]; // ['Polychromes', 'Hamster Cage Pass', ...]
	premiumCurrency?: { amount: number; confidence: Confidence };
	provenance: Provenance;
}

/** A synergy, anti-synergy or lead rule the engine applies. */
export interface PairRule {
	game: GameId;
	kind: 'synergy' | 'anti' | 'lead';
	a: string; // character id
	b?: string; // character id, or a tag such as 'role:Stun' / 'needs:disorder'
	points: number;
	why: string;
	status: 'proposed' | 'approved' | 'rejected';
	origin: 'user' | 'guide' | 'ai' | 'kit-text' | 'usage';
	provenance: Provenance;
}
```

Add `UsageRow` (mode, stage, members, appearance %, average score), `TierRow`, `Code` and `Announcement` the same way as you reach them in [Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md); each carries a `provenance`.

## 1.2 Install Drizzle

```bash
cd packages/db
bun add drizzle-orm
bun add -d drizzle-kit
```

We use Bun's built-in SQLite driver (`bun:sqlite`), so there is no native module to compile.

## 1.3 Schema — `packages/db/src/schema.ts`

One file, grouped by purpose. JSON columns hold arrays and nested objects; Drizzle types them with `$type<…>()`.

```ts
// Database schema. Synced data (game_*), account data (profile-scoped) and app state live together
// in one SQLite file under DATA_DIR. Every synced table has a provenance column.
import { sqliteTable, text, integer, real, blob, primaryKey, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { Provenance } from '@gp/core';

const prov = () => text('provenance', { mode: 'json' }).$type<Provenance>().notNull();
const now = () => text('updated_at').notNull().$defaultFn(() => new Date().toISOString());

// ── Synced game data ──
export const characters = sqliteTable('characters', {
	game: text('game').notNull(), id: text('id').notNull(),
	name: text('name').notNull(), rarity: text('rarity').notNull(), role: text('role').notNull(),
	attribute: text('attribute').notNull(), attributeVariant: text('attribute_variant'),
	faction: text('faction'), iconUrl: text('icon_url'), released: integer('released', { mode: 'boolean' }).notNull(),
	kit: text('kit', { mode: 'json' }).$type<{ additionalAbility?: string; skills?: unknown; tags?: string[] }>(),
	provenance: prov(), updatedAt: now()
}, (t) => [primaryKey({ columns: [t.game, t.id] })]);

export const weapons = sqliteTable('weapons', {
	game: text('game').notNull(), id: text('id').notNull(), name: text('name').notNull(),
	rarity: text('rarity').notNull(), role: text('role').notNull(), signatureFor: text('signature_for'),
	iconUrl: text('icon_url'), provenance: prov(), updatedAt: now()
}, (t) => [primaryKey({ columns: [t.game, t.id] })]);

export const banners = sqliteTable('banners', {
	game: text('game').notNull(), id: text('id').notNull(), channelName: text('channel_name').notNull(),
	kind: text('kind').notNull(), featuredIds: text('featured_ids', { mode: 'json' }).$type<string[]>().notNull(),
	featuredA: text('featured_a', { mode: 'json' }).$type<string[]>().notNull(),
	startAt: text('start_at'), endAt: text('end_at').notNull(), isRerun: integer('is_rerun', { mode: 'boolean' }).notNull(),
	version: text('version').notNull(), provenance: prov(), updatedAt: now()
}, (t) => [primaryKey({ columns: [t.game, t.id] })]);

export const announcements = sqliteTable('announcements', {
	game: text('game').notNull(), postId: text('post_id').notNull(), kind: text('kind').notNull(),
	subject: text('subject').notNull(), characterName: text('character_name'), postedAt: text('posted_at').notNull(),
	provenance: prov()
}, (t) => [primaryKey({ columns: [t.game, t.postId] })]);

export const events = sqliteTable('events', {
	game: text('game').notNull(), id: text('id').notNull(), name: text('name').notNull(),
	startAt: text('start_at'), endAt: text('end_at').notNull(), requirements: text('requirements'),
	rewardTypes: text('reward_types', { mode: 'json' }).$type<string[]>().notNull(),
	currencyAmount: integer('currency_amount'), currencyConfidence: text('currency_confidence'),
	provenance: prov(), updatedAt: now()
}, (t) => [primaryKey({ columns: [t.game, t.id] })]);

export const tiers = sqliteTable('tiers', {
	game: text('game').notNull(), characterId: text('character_id').notNull(), tier: text('tier').notNull(),
	role: text('role').notNull(), asOf: text('as_of').notNull(), provenance: prov()
}, (t) => [primaryKey({ columns: [t.game, t.characterId, t.asOf] })]);

export const teamUsage = sqliteTable('team_usage', {
	game: text('game').notNull(), mode: text('mode').notNull(), stage: text('stage').notNull(),
	members: text('members', { mode: 'json' }).$type<string[]>().notNull(), // sorted character ids
	appearance: real('appearance').notNull(), avgScore: integer('avg_score'), asOf: text('as_of').notNull(), provenance: prov()
});

export const codes = sqliteTable('codes', {
	game: text('game').notNull(), code: text('code').notNull(), rewards: text('rewards').notNull(),
	firstSeen: text('first_seen').notNull(), expiredAt: text('expired_at'), provenance: prov()
}, (t) => [primaryKey({ columns: [t.game, t.code] })]);

export const rules = sqliteTable('rules', {
	id: integer('id').primaryKey({ autoIncrement: true }), game: text('game').notNull(), kind: text('kind').notNull(),
	a: text('a').notNull(), b: text('b'), points: integer('points').notNull(), why: text('why').notNull(),
	status: text('status').notNull(), origin: text('origin').notNull(), quote: text('quote'), provenance: prov()
});

// ── Pipeline bookkeeping ──
export const snapshots = sqliteTable('snapshots', {
	id: integer('id').primaryKey({ autoIncrement: true }), source: text('source').notNull(), key: text('key').notNull(),
	fetchedAt: text('fetched_at').notNull(), sha256: text('sha256').notNull(), body: blob('body').notNull() // zstd/gzip
}, (t) => [uniqueIndex('snap_src_hash').on(t.source, t.key, t.sha256)]);

export const sourceHealth = sqliteTable('source_health', {
	source: text('source').primaryKey(), lastOk: text('last_ok'), lastError: text('last_error'),
	lastErrorAt: text('last_error_at'), status: text('status').notNull() // ok | degraded | blocked | off
});

export const jobs = sqliteTable('jobs', {
	id: integer('id').primaryKey({ autoIncrement: true }), name: text('name').notNull(), startedAt: text('started_at').notNull(),
	finishedAt: text('finished_at'), status: text('status').notNull(), error: text('error'), stats: text('stats', { mode: 'json' })
});

export const domainEvents = sqliteTable('domain_events', {
	id: integer('id').primaryKey({ autoIncrement: true }), type: text('type').notNull(),
	payload: text('payload', { mode: 'json' }).notNull(), createdAt: text('created_at').notNull(),
	processedAt: text('processed_at')
});

// ── People and their accounts ──
export const profiles = sqliteTable('profiles', {
	id: integer('id').primaryKey({ autoIncrement: true }), name: text('name').notNull(),
	settings: text('settings', { mode: 'json' }).notNull().$defaultFn(() => ({}))
});

export const accounts = sqliteTable('accounts', {
	id: integer('id').primaryKey({ autoIncrement: true }), profileId: integer('profile_id').notNull(),
	provider: text('provider').notNull(), // hoyolab | enka-uid | kuro-log
	game: text('game'), uid: text('uid'), secret: blob('secret'), // AES-GCM ciphertext of cookies
	lastSyncAt: text('last_sync_at'), status: text('status').notNull()
});

export const roster = sqliteTable('roster', {
	profileId: integer('profile_id').notNull(), game: text('game').notNull(), characterId: text('character_id').notNull(),
	level: integer('level'), rank: integer('rank'), // Mindscape / constellation / eidolon
	weaponId: text('weapon_id'), weaponRank: integer('weapon_rank'), gear: text('gear', { mode: 'json' }),
	source: text('source').notNull(), updatedAt: now()
}, (t) => [primaryKey({ columns: [t.profileId, t.game, t.characterId] })]);

export const wishlist = sqliteTable('wishlist', {
	profileId: integer('profile_id').notNull(), game: text('game').notNull(), characterId: text('character_id').notNull(),
	wanted: integer('wanted', { mode: 'boolean' }).notNull(), planned: integer('planned', { mode: 'boolean' }).notNull(),
	withWeapon: integer('with_weapon', { mode: 'boolean' }).notNull().default(false)
}, (t) => [primaryKey({ columns: [t.profileId, t.game, t.characterId] })]);

export const pulls = sqliteTable('pulls', {
	profileId: integer('profile_id').notNull(), game: text('game').notNull(), gachaId: text('gacha_id').notNull(),
	bannerType: text('banner_type').notNull(), itemId: text('item_id').notNull(), name: text('name').notNull(),
	rarity: text('rarity').notNull(), time: text('time').notNull()
}, (t) => [primaryKey({ columns: [t.profileId, t.game, t.gachaId] })]);

export const goals = sqliteTable('goals', {
	id: integer('id').primaryKey({ autoIncrement: true }), profileId: integer('profile_id').notNull(), game: text('game').notNull(),
	target: text('target', { mode: 'json' }).notNull(), // {kind:'character'|'weapon', id, level, skills, core}
	dueAt: text('due_at')
});

export const inventory = sqliteTable('inventory', {
	profileId: integer('profile_id').notNull(), game: text('game').notNull(), materialId: text('material_id').notNull(),
	count: integer('count').notNull(), updatedAt: now()
}, (t) => [primaryKey({ columns: [t.profileId, t.game, t.materialId] })]);

export const savedTeams = sqliteTable('saved_teams', {
	id: integer('id').primaryKey({ autoIncrement: true }), profileId: integer('profile_id').notNull(), game: text('game').notNull(),
	members: text('members', { mode: 'json' }).$type<string[]>().notNull(), // ordered: index 0 leads
	buddy: text('buddy'), assignedTo: text('assigned_to'), score: integer('score')
});

// ── Alerts and automation ──
export const alertRules = sqliteTable('alert_rules', {
	id: integer('id').primaryKey({ autoIncrement: true }), profileId: integer('profile_id').notNull(),
	eventType: text('event_type').notNull(), channels: text('channels', { mode: 'json' }).$type<string[]>().notNull(),
	enabled: integer('enabled', { mode: 'boolean' }).notNull()
});

export const sentAlerts = sqliteTable('sent_alerts', {
	key: text('key').primaryKey(), // `${profileId}:${eventType}:${subjectId}:${status}`
	sentAt: text('sent_at').notNull()
});

export const pushSubscriptions = sqliteTable('push_subscriptions', {
	id: integer('id').primaryKey({ autoIncrement: true }), profileId: integer('profile_id').notNull(),
	endpoint: text('endpoint').notNull().unique(), keys: text('keys', { mode: 'json' }).notNull()
});

export const checkins = sqliteTable('checkins', {
	profileId: integer('profile_id').notNull(), game: text('game').notNull(), day: text('day').notNull(),
	result: text('result').notNull(), reward: text('reward')
}, (t) => [primaryKey({ columns: [t.profileId, t.game, t.day] })]);
```

## 1.4 Connection — `packages/db/src/index.ts`

```ts
// Opens the single SQLite database. WAL mode lets web (reads) and worker (writes) share it safely.
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { mkdirSync } from 'node:fs';
import * as schema from './schema';

const dir = process.env.DATA_DIR ?? './data';
mkdirSync(dir, { recursive: true });
const sqlite = new Database(`${dir}/planner.sqlite`, { create: true });
sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');

export const db = drizzle(sqlite, { schema });
export * as t from './schema';
```

## 1.5 Migrations

`packages/db/drizzle.config.ts`:

```ts
// drizzle-kit reads this to diff schema.ts against the migrations folder.
import { defineConfig } from 'drizzle-kit';
export default defineConfig({ dialect: 'sqlite', schema: './src/schema.ts', out: './migrations' });
```

Add scripts to `packages/db/package.json`: `"generate": "drizzle-kit generate"` and `"migrate": "bun src/migrate.ts"`, where `src/migrate.ts` runs `migrate(db, { migrationsFolder: new URL('../migrations', import.meta.url).pathname })` from `drizzle-orm/bun-sqlite/migrator`. Then:

Write `migrate.ts` as an exported function so the worker can call it on start in [Phase 3](05-phase-3-worker-and-scheduler.md), and add `"./migrate": "./src/migrate.ts"` to the package's `exports`:

```ts
// Applies any pending SQL migrations. Exported for the worker; runs directly when called as a script.
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { db } from './index';

export function migrateDb() {
	migrate(db, { migrationsFolder: new URL('../migrations', import.meta.url).pathname });
}

// `bun src/migrate.ts` (the db:migrate script) runs it immediately.
if (import.meta.main) migrateDb();
```

```bash
bun run db:generate   # writes migrations/0000_*.sql
bun run db:migrate    # creates data/planner.sqlite
```

Every later schema change is: edit `schema.ts` → `db:generate` → commit the new SQL file → `db:migrate`. The worker also runs migrations on start, so production upgrades itself.

## 1.6 Seed a profile

`packages/db/src/seed.ts` inserts one profile named after you plus default alert rules (announced, 3 days before, live, 2 days before end, codes, check-in failed). Run it once with `bun packages/db/src/seed.ts`.

## Done when

- [ ] `data/planner.sqlite` exists and every table above is present (open it in the SQLite Viewer extension).
- [ ] A test in `packages/db/test/schema.test.ts` inserts and reads back a `characters` row with provenance.
- [ ] `bun run typecheck` passes with the new types.

---

[← Phase 0 — Repository and monorepo setup](02-phase-0-repository-and-monorepo-setup.md) · [Contents](README.md) · [Phase 2 — Sync pipeline and the ZZZ adapters →](04-phase-2-sync-pipeline-and-the-zzz.md)
