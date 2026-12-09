// Database schema. Synced data (game_*), account data (profile-scoped) and app state live together
// in one SQLite file under DATA_DIR. Every synced table has a provenance column.

import type { CharacterKit, Provenance } from '@gp/core';
import { blob, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const prov = () => text('provenance', { mode: 'json' }).$type<Provenance>().notNull();
const now = () =>
	text('updated_at')
		.notNull()
		.$defaultFn(() => new Date().toISOString());

// ── Synced game data ──
export const characters = sqliteTable(
	'characters',
	{
		game: text('game').notNull(),
		id: text('id').notNull(),
		name: text('name').notNull(),
		rarity: text('rarity').notNull(),
		role: text('role').notNull(),
		attribute: text('attribute').notNull(),
		attributeVariant: text('attribute_variant'),
		faction: text('faction'),
		iconUrl: text('icon_url'),
		released: integer('released', { mode: 'boolean' }).notNull(),
		// Official kit details from the wiki (skills, Additional Ability, Mindscapes, stats).
		kit: text('kit', { mode: 'json' }).$type<CharacterKit>(),
		provenance: prov(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

export const weapons = sqliteTable(
	'weapons',
	{
		game: text('game').notNull(),
		id: text('id').notNull(),
		name: text('name').notNull(),
		rarity: text('rarity').notNull(),
		role: text('role').notNull(),
		signatureFor: text('signature_for'),
		iconUrl: text('icon_url'),
		// Wiki details (Phase 2.6): effect text, per-refinement text R1–R5 and max-level stats.
		version: text('version'),
		effectName: text('effect_name'),
		effect: text('effect'),
		refinements: text('refinements', { mode: 'json' }).$type<string[]>(),
		stats: text('stats', { mode: 'json' }).$type<{ label: string; value: string }[]>(),
		provenance: prov(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

export const banners = sqliteTable(
	'banners',
	{
		game: text('game').notNull(),
		id: text('id').notNull(),
		channelName: text('channel_name').notNull(),
		kind: text('kind').notNull(),
		featuredIds: text('featured_ids', { mode: 'json' }).$type<string[]>().notNull(),
		featuredA: text('featured_a', { mode: 'json' }).$type<string[]>().notNull(),
		startAt: text('start_at'),
		endAt: text('end_at').notNull(),
		isRerun: integer('is_rerun', { mode: 'boolean' }).notNull(),
		version: text('version').notNull(),
		// Banner art: an admin upload (/assets/<hash>) until a source provides one (Phase 8.9).
		artUrl: text('art_url'),
		provenance: prov(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

export const announcements = sqliteTable(
	'announcements',
	{
		game: text('game').notNull(),
		postId: text('post_id').notNull(),
		kind: text('kind').notNull(),
		subject: text('subject').notNull(),
		characterName: text('character_name'),
		postedAt: text('posted_at').notNull(),
		provenance: prov(),
	},
	(t) => [primaryKey({ columns: [t.game, t.postId] })],
);

export const events = sqliteTable(
	'events',
	{
		game: text('game').notNull(),
		id: text('id').notNull(),
		name: text('name').notNull(),
		startAt: text('start_at'),
		endAt: text('end_at').notNull(),
		requirements: text('requirements'),
		rewardTypes: text('reward_types', { mode: 'json' }).$type<string[]>().notNull(),
		currencyAmount: integer('currency_amount'),
		currencyConfidence: text('currency_confidence'),
		provenance: prov(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

export const tiers = sqliteTable(
	'tiers',
	{
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		tier: text('tier').notNull(),
		role: text('role').notNull(),
		asOf: text('as_of').notNull(),
		provenance: prov(),
	},
	(t) => [primaryKey({ columns: [t.game, t.characterId, t.asOf] })],
);

export const teamUsage = sqliteTable(
	'team_usage',
	{
		game: text('game').notNull(),
		mode: text('mode').notNull(),
		stage: text('stage').notNull(),
		members: text('members', { mode: 'json' }).$type<string[]>().notNull(), // sorted character ids
		appearance: real('appearance').notNull(),
		avgScore: integer('avg_score'),
		asOf: text('as_of').notNull(),
		provenance: prov(),
	},
	// One row per team per stage per stats snapshot, so a re-sync updates instead of duplicating.
	(t) => [primaryKey({ columns: [t.game, t.mode, t.stage, t.members, t.asOf] })],
);

export const codes = sqliteTable(
	'codes',
	{
		game: text('game').notNull(),
		code: text('code').notNull(),
		rewards: text('rewards').notNull(),
		firstSeen: text('first_seen').notNull(),
		expiredAt: text('expired_at'),
		// Consecutive syncs in which no code source listed this code; two in a row marks it expired.
		missedRuns: integer('missed_runs').notNull().default(0),
		provenance: prov(),
	},
	(t) => [primaryKey({ columns: [t.game, t.code] })],
);

// Version update times; banners that start "after the version update" take their start from here.
export const versions = sqliteTable(
	'versions',
	{
		game: text('game').notNull(),
		version: text('version').notNull(),
		updateAt: text('update_at').notNull(),
		provenance: prov(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.version] })],
);

// Wiki items besides characters and weapons: Drive Disc sets, Bangboo, materials, enemies.
// One table keyed by kind keeps the Database page's queries uniform; `data` holds kind-specific fields.
export const catalog = sqliteTable(
	'catalog',
	{
		game: text('game').notNull(),
		kind: text('kind').notNull(), // disc | bangboo | material | enemy
		id: text('id').notNull(),
		name: text('name').notNull(),
		rarity: text('rarity'),
		iconUrl: text('icon_url'),
		data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
		provenance: prov(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.kind, t.id] })],
);

// Community build recommendations: item names and counts only.
export const builds = sqliteTable(
	'builds',
	{
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		weapons: text('weapons', { mode: 'json' }).$type<string[]>().notNull(),
		discSets: text('disc_sets', { mode: 'json' }).$type<{ four?: string; two?: string[] }>().notNull(),
		materials: text('materials', { mode: 'json' }).$type<{ name: string; count: number }[]>().notNull(),
		// Phase 5.13: what the build score compares against.
		mainStats: text('main_stats', { mode: 'json' }).$type<Record<string, string[]>>(),
		subPriority: text('sub_priority', { mode: 'json' }).$type<string[]>(),
		skillPriority: text('skill_priority', { mode: 'json' }).$type<string[]>(),
		provenance: prov(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.characterId] })],
);

export const rules = sqliteTable('rules', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	game: text('game').notNull(),
	kind: text('kind').notNull(),
	a: text('a').notNull(),
	b: text('b'),
	points: integer('points').notNull(),
	why: text('why').notNull(),
	status: text('status').notNull(),
	origin: text('origin').notNull(),
	quote: text('quote'),
	provenance: prov(),
	// Phase 9: when a person approved or rejected it (the review panel's Undo reverts the latest one).
	decidedAt: text('decided_at'),
	decidedBy: integer('decided_by'),
});

// ── Pipeline bookkeeping ──
export const snapshots = sqliteTable(
	'snapshots',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		source: text('source').notNull(),
		key: text('key').notNull(),
		fetchedAt: text('fetched_at').notNull(),
		sha256: text('sha256').notNull(),
		body: blob('body').notNull(), // zstd/gzip
	},
	(t) => [uniqueIndex('snap_src_hash').on(t.source, t.key, t.sha256)],
);

export const sourceHealth = sqliteTable('source_health', {
	source: text('source').primaryKey(),
	lastOk: text('last_ok'),
	lastError: text('last_error'),
	lastErrorAt: text('last_error_at'),
	status: text('status').notNull(), // ok | degraded | blocked | off
	// Phase 8: consecutive failed runs; the third emits source.failed.
	failures: integer('failures').notNull().default(0),
});

export const jobs = sqliteTable('jobs', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull(),
	startedAt: text('started_at').notNull(),
	finishedAt: text('finished_at'),
	status: text('status').notNull(),
	error: text('error'),
	stats: text('stats', { mode: 'json' }),
});

export const domainEvents = sqliteTable('domain_events', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	type: text('type').notNull(),
	payload: text('payload', { mode: 'json' }).notNull(),
	createdAt: text('created_at').notNull(),
	processedAt: text('processed_at'),
	// Event-loop retries (Phase 3): a subscriber error bumps attempts; after 5 the event is marked dead.
	attempts: integer('attempts').notNull().default(0),
	lastError: text('last_error'),
});

// ── People and their accounts ──
export const profiles = sqliteTable('profiles', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull(),
	// Phase 8: the user who owns this profile (null only for profiles made before sign-in existed).
	ownerUserId: integer('owner_user_id'),
	settings: text('settings', { mode: 'json' })
		.notNull()
		.$defaultFn(() => ({})),
	// Phase 12C: per setting key, its version and when it last changed ({ key: { v, at } }).
	settingsMeta: text('settings_meta', { mode: 'json' })
		.$type<Record<string, { v: number; at: string }>>()
		.notNull()
		.default({}),
});

export const accounts = sqliteTable('accounts', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	profileId: integer('profile_id').notNull(),
	provider: text('provider').notNull(), // hoyolab | enka-uid | kuro-log
	game: text('game'),
	uid: text('uid'),
	// What HoYoLAB reports for the game account (Phase 4): shown on the Accounts page.
	nickname: text('nickname'),
	server: text('server'),
	level: integer('level'),
	secret: blob('secret', { mode: 'buffer' }), // AES-GCM ciphertext of cookies
	lastSyncAt: text('last_sync_at'),
	status: text('status').notNull(),
});

export const roster = sqliteTable(
	'roster',
	{
		profileId: integer('profile_id').notNull(),
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		level: integer('level'),
		rank: integer('rank'), // Mindscape / constellation / eidolon
		weaponId: text('weapon_id'),
		weaponRank: integer('weapon_rank'),
		gear: text('gear', { mode: 'json' }),
		source: text('source').notNull(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.profileId, t.game, t.characterId] })],
);

export const wishlist = sqliteTable(
	'wishlist',
	{
		profileId: integer('profile_id').notNull(),
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		wanted: integer('wanted', { mode: 'boolean' }).notNull(),
		planned: integer('planned', { mode: 'boolean' }).notNull(),
		withWeapon: integer('with_weapon', { mode: 'boolean' }).notNull().default(false),
		// Phase 12C: bumped on every write; updated_at (ISO) decides "newest wins" for offline edits.
		version: integer('version').notNull().default(1),
		updatedAt: text('updated_at'),
	},
	(t) => [primaryKey({ columns: [t.profileId, t.game, t.characterId] })],
);

export const pulls = sqliteTable(
	'pulls',
	{
		profileId: integer('profile_id').notNull(),
		game: text('game').notNull(),
		gachaId: text('gacha_id').notNull(),
		bannerType: text('banner_type').notNull(),
		itemId: text('item_id').notNull(),
		name: text('name').notNull(),
		rarity: text('rarity').notNull(),
		time: text('time').notNull(),
	},
	(t) => [primaryKey({ columns: [t.profileId, t.game, t.gachaId] })],
);

export const goals = sqliteTable('goals', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	profileId: integer('profile_id').notNull(),
	game: text('game').notNull(),
	target: text('target', { mode: 'json' }).notNull(), // {kind:'character'|'weapon', id, level, skills, core}
	dueAt: text('due_at'),
	// Phase 12C: bumped on every write; updated_at (ISO) decides "newest wins" for offline edits.
	version: integer('version').notNull().default(1),
	updatedAt: text('updated_at'),
	// Phase 12C: the id a device gave a goal it created offline, so later offline edits can find it.
	clientId: text('client_id'),
});

export const inventory = sqliteTable(
	'inventory',
	{
		profileId: integer('profile_id').notNull(),
		game: text('game').notNull(),
		materialId: text('material_id').notNull(),
		count: integer('count').notNull(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.profileId, t.game, t.materialId] })],
);

export const savedTeams = sqliteTable('saved_teams', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	profileId: integer('profile_id').notNull(),
	game: text('game').notNull(),
	members: text('members', { mode: 'json' }).$type<string[]>().notNull(), // ordered: index 0 leads
	buddy: text('buddy'),
	assignedTo: text('assigned_to'),
	score: integer('score'),
	// Phase 12C: bumped on every write; updated_at (ISO) decides "newest wins" for offline edits.
	version: integer('version').notNull().default(1),
	updatedAt: text('updated_at'),
	// Phase 12C: the id a device gave a team it saved offline.
	clientId: text('client_id'),
});

// ── Alerts and automation ──
export const alertRules = sqliteTable('alert_rules', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	profileId: integer('profile_id').notNull(),
	eventType: text('event_type').notNull(),
	channels: text('channels', { mode: 'json' }).$type<string[]>().notNull(),
	enabled: integer('enabled', { mode: 'boolean' }).notNull(),
});

export const sentAlerts = sqliteTable('sent_alerts', {
	key: text('key').primaryKey(), // `${profileId}:${eventType}:${subjectId}:${status}`
	sentAt: text('sent_at').notNull(),
});

export const pushSubscriptions = sqliteTable('push_subscriptions', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	profileId: integer('profile_id').notNull(),
	endpoint: text('endpoint').notNull().unique(),
	keys: text('keys', { mode: 'json' }).notNull(),
});

export const checkins = sqliteTable(
	'checkins',
	{
		profileId: integer('profile_id').notNull(),
		game: text('game').notNull(),
		day: text('day').notNull(),
		result: text('result').notNull(),
		reward: text('reward'),
	},
	(t) => [primaryKey({ columns: [t.profileId, t.game, t.day] })],
);

// ── Account data from the sidecar (Phase 4) ──

// Latest per-account readings: real-time notes, balances and pity, monthly income.
export const accountState = sqliteTable(
	'account_state',
	{
		accountId: integer('account_id').notNull(),
		kind: text('kind').notNull(), // notes | gacha | income
		data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
		fetchedAt: text('fetched_at').notNull(),
	},
	(t) => [primaryKey({ columns: [t.accountId, t.kind] })],
);

// Your own Shiyu Defense and Deadly Assault results, one row per account, mode and cycle.
export const endgameRuns = sqliteTable(
	'endgame_runs',
	{
		accountId: integer('account_id').notNull(),
		game: text('game').notNull(),
		mode: text('mode').notNull(), // shiyu | deadly-assault
		cycleId: text('cycle_id').notNull(),
		startAt: text('start_at'),
		endAt: text('end_at'),
		summary: text('summary', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
		detail: text('detail', { mode: 'json' }),
		fetchedAt: text('fetched_at').notNull(),
	},
	(t) => [primaryKey({ columns: [t.accountId, t.mode, t.cycleId] })],
);

// Code redemption results per account, so each code is tried once per account.
export const redeemed = sqliteTable(
	'redeemed',
	{
		accountId: integer('account_id').notNull(),
		code: text('code').notNull(),
		status: text('status').notNull(), // redeemed | already_redeemed | error
		error: text('error'),
		at: text('at').notNull(),
	},
	(t) => [primaryKey({ columns: [t.accountId, t.code] })],
);

// ── Engine (Phase 5) ──

// Results the worker computes and the web app reads: team lists, endgame picks, priorities, plans, build scores.
export const engineCache = sqliteTable(
	'engine_cache',
	{
		profileId: integer('profile_id').notNull(),
		kind: text('kind').notNull(), // teams | endgame | priority | freepick | plan | odds | builds
		key: text('key').notNull(), // e.g. "owned" / "projected" for teams, a character id for builds
		data: text('data', { mode: 'json' }).notNull(),
		computedAt: text('computed_at').notNull(),
	},
	(t) => [primaryKey({ columns: [t.profileId, t.kind, t.key] })],
);

// Kit tags the rules match on ("needs:disorder"): from your own rules, guides, or approved AI proposals.
export const characterTags = sqliteTable(
	'character_tags',
	{
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		tag: text('tag').notNull(),
		origin: text('origin').notNull(), // user | guide | ai
		why: text('why'),
	},
	(t) => [primaryKey({ columns: [t.game, t.characterId, t.tag] })],
);

// Hand-written Additional Ability conditions for text the parser cannot read (cli aa-set, later a page).
export const aaOverrides = sqliteTable(
	'aa_overrides',
	{
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		condition: text('condition', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.characterId] })],
);

// Where each material drops and what a run costs. Values no source states are estimates you can edit.
export const materials = sqliteTable(
	'materials',
	{
		game: text('game').notNull(),
		name: text('name').notNull(),
		activity: text('activity').notNull(),
		batteryPerRun: integer('battery_per_run').notNull(),
		dropsPerRun: real('drops_per_run').notNull(),
		confidence: text('confidence').notNull(), // estimate | user | official
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.name] })],
);

// ── Sign-in, admin and manual data (Phase 8) ──

export const users = sqliteTable('users', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull().unique(),
	passwordHash: text('password_hash').notNull(), // Bun.password (argon2id)
	role: text('role').notNull().default('member'), // admin | member
	createdAt: text('created_at').notNull(),
});

// Only the SHA-256 of each session token is stored; the token itself lives in the browser cookie.
export const sessions = sqliteTable('sessions', {
	idHash: text('id_hash').primaryKey(),
	userId: integer('user_id').notNull(),
	expiresAt: text('expires_at').notNull(),
});

// Every admin write, with the record before and after.
export const auditLog = sqliteTable('audit_log', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id'),
	action: text('action').notNull(),
	game: text('game'),
	kind: text('kind'),
	entityId: text('entity_id'),
	before: text('before', { mode: 'json' }),
	after: text('after', { mode: 'json' }),
	at: text('at').notNull(),
});

// Hand-entered values. fallback: used only while no source has a value. override: always wins until removed.
export const manualEntries = sqliteTable('manual_entries', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	game: text('game').notNull(),
	kind: text('kind').notNull(), // a RecordKind: characters, weapons, banners, events, catalog…
	entityId: text('entity_id').notNull(),
	fields: text('fields', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
	mode: text('mode').notNull(), // fallback | override
	note: text('note'),
	createdBy: integer('created_by'),
	createdAt: text('created_at').notNull(),
	retiredAt: text('retired_at'),
});

// Uploaded images, stored once per content hash as WebP under DATA_DIR/uploads.
export const assets = sqliteTable('assets', {
	hash: text('hash').primaryKey(),
	originalName: text('original_name'),
	width: integer('width'),
	height: integer('height'),
	uploadedBy: integer('uploaded_by'),
	uploadedAt: text('uploaded_at').notNull(),
});

// Data that is missing even though every source reports success (the hourly gaps job).
export const dataGaps = sqliteTable('data_gaps', {
	key: text('key').primaryKey(),
	game: text('game').notNull(),
	kind: text('kind').notNull(),
	entityId: text('entity_id'),
	reason: text('reason').notNull(),
	detectedAt: text('detected_at').notNull(),
	resolvedAt: text('resolved_at'),
});

// ── Phase 9: AI assist ──

// Household-wide settings an admin controls (the AI provider, models and budget), one JSON value per key.
export const appSettings = sqliteTable('app_settings', {
	key: text('key').primaryKey(),
	value: text('value', { mode: 'json' }).notNull(),
	updatedAt: now(),
});

// Tokens used per calendar month (UTC), so the provider can refuse calls past the monthly budget.
export const aiUsage = sqliteTable('ai_usage', {
	month: text('month').primaryKey(), // 2026-12
	inputTokens: integer('input_tokens').notNull().default(0),
	outputTokens: integer('output_tokens').notNull().default(0),
	calls: integer('calls').notNull().default(0),
});

// AI output cached by what it was made from: team summaries (key = team, hash = its score parts), patch
// impact per profile and version, and the kit hash each agent's rules were last extracted from.
export const aiCache = sqliteTable(
	'ai_cache',
	{
		kind: text('kind').notNull(), // summary | patch | rules
		key: text('key').notNull(),
		hash: text('hash').notNull(),
		data: text('data', { mode: 'json' }).notNull(),
		model: text('model'),
		createdAt: text('created_at').notNull(),
	},
	(t) => [primaryKey({ columns: [t.kind, t.key] })],
);

// ── Phase 9B: the gacha-dailies VM (in-game dailies) ──

// One row per gacha-dailies run, keyed by the orchestrator's own run id. Filled from its webhooks and the
// 5-minute status poll, so a missed webhook only delays an update.
export const automationRuns = sqliteTable('automation_runs', {
	id: text('id').primaryKey(),
	startedAt: text('started_at').notNull(),
	finishedAt: text('finished_at'),
	result: text('result').notNull(), // running | ok | partial | failed | stopped
	trigger: text('trigger').notNull(), // schedule | planner | after-maintenance
	error: text('error'),
});

// Per game within a run: result, how long it took, the error and any failure screenshots (names on the
// orchestrator; the planner proxies them to admins only, since they can show the UID).
export const automationGameResults = sqliteTable(
	'automation_game_results',
	{
		runId: text('run_id').notNull(),
		game: text('game').notNull(), // zzz | genshin | hsr | wuwa
		result: text('result').notNull(), // ok | failed | skipped | running
		durationS: integer('duration_s'),
		error: text('error'),
		screenshots: text('screenshots', { mode: 'json' }).$type<string[]>().notNull().default([]),
		finishedAt: text('finished_at'),
	},
	(t) => [primaryKey({ columns: [t.runId, t.game] })],
);

// Inventory counts read from inventory screenshots (9B.8, experiment): proposals a person confirms on the
// Goals page; confirmed ones are written to `inventory`.
export const inventoryProposals = sqliteTable('inventory_proposals', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	profileId: integer('profile_id').notNull(),
	game: text('game').notNull(),
	materialId: text('material_id').notNull(),
	count: integer('count').notNull(),
	runId: text('run_id'),
	screenshot: text('screenshot'),
	status: text('status').notNull().default('proposed'), // proposed | confirmed | rejected
	createdAt: text('created_at').notNull(),
});

// ── Phase 9C: the knowledge hub (wiki pages, voice lines, outfits, media, story, activities, news, guides) ──
// Wiki text is CC BY-SA from the ZZZ Fandom wiki: every row keeps its page URL so the page can credit it.
// Third-party sites (zzz-build, YouTube, review sites) are stored as titles, summaries they publish for
// sharing, dates and links only, never their article text.

// One wiki page read into plain-text sections: agent lore, factions, terms, activities, systems.
export const wikiPages = sqliteTable(
	'wiki_pages',
	{
		game: text('game').notNull(),
		title: text('title').notNull(),
		kind: text('kind').notNull(), // lore | faction | term | activity | system | npc
		subjectId: text('subject_id'), // the agent a lore page is about
		summary: text('summary'),
		sections: text('sections', { mode: 'json' }).$type<{ heading: string; text: string }[]>().notNull(),
		facts: text('facts', { mode: 'json' }).$type<Record<string, string>>().notNull().default({}),
		revid: integer('revid'),
		url: text('url').notNull(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.title] })],
);

// Voice-over lines per agent, in the wiki's order. `audio` is the wiki's file name: the page plays it
// from the wiki (no copy is stored).
export const voiceLines = sqliteTable(
	'voice_lines',
	{
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		key: text('key').notNull(),
		group: text('group').notNull(), // Menu | Hollow | Quality Time | …
		title: text('title').notNull(),
		text: text('text').notNull(),
		audio: text('audio'),
		sort: integer('sort').notNull(),
		url: text('url').notNull(),
	},
	(t) => [primaryKey({ columns: [t.game, t.characterId, t.key] })],
);

// Agent outfits from the wiki: name, kind (Default, paid, event), description, how to get it.
export const outfits = sqliteTable(
	'outfits',
	{
		game: text('game').notNull(),
		id: text('id').notNull(),
		characterId: text('character_id'),
		name: text('name').notNull(),
		kind: text('kind'),
		description: text('description'),
		obtain: text('obtain'),
		image: text('image'), // the wiki's file name, shown from the wiki
		url: text('url').notNull(),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

// Videos and official media: YouTube uploads from the channels you chose, and official videos the wiki
// lists. Title, channel, date and link only.
export const media = sqliteTable(
	'media',
	{
		game: text('game').notNull(),
		id: text('id').notNull(), // youtube:<videoId>
		kind: text('kind').notNull(), // video | official
		title: text('title').notNull(),
		channel: text('channel'),
		channelId: text('channel_id'),
		publishedAt: text('published_at'),
		thumb: text('thumb'),
		url: text('url').notNull(),
		// Agent ids the title mentions, matched by name.
		mentions: text('mentions', { mode: 'json' }).$type<string[]>().notNull().default([]),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

// Story entries (episodes, agent stories, commissions): title, kind, chapter, the agents in it, summary.
export const story = sqliteTable(
	'story',
	{
		game: text('game').notNull(),
		id: text('id').notNull(), // the wiki page title
		kind: text('kind').notNull(), // Main Story | Agent Story | Commission | Event Story
		title: text('title').notNull(),
		chapter: text('chapter'),
		sort: text('sort'), // "2.6.4" for season.chapter.episode, so episodes order naturally
		summary: text('summary'),
		characters: text('characters', { mode: 'json' }).$type<string[]>().notNull().default([]), // agent ids
		url: text('url').notNull(),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

// Game modes for the Activities page: what it is, when it resets, what it pays (from the wiki page).
export const activities = sqliteTable(
	'activities',
	{
		game: text('game').notNull(),
		id: text('id').notNull(), // shiyu | deadly-assault | hollow-zero | …
		name: text('name').notNull(),
		kind: text('kind').notNull(), // Endgame | Permanent | Event
		reset: text('reset'),
		rewards: text('rewards'),
		facts: text('facts', { mode: 'json' }).$type<string[]>().notNull().default([]),
		mode: text('mode'), // the usage/endgame mode key, when there is one
		url: text('url').notNull(),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

// News feed items from sites other than HoYoLAB (which has its own announcements table): zzz-build
// articles today. Headline, the site's own share summary, date, image and link.
export const articles = sqliteTable(
	'articles',
	{
		game: text('game').notNull(),
		id: text('id').notNull(), // the article URL
		source: text('source').notNull(), // zzz-build
		title: text('title').notNull(),
		summary: text('summary'),
		publishedAt: text('published_at'),
		image: text('image'),
		url: text('url').notNull(),
		mentions: text('mentions', { mode: 'json' }).$type<string[]>().notNull().default([]),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);

// The Guides index: wiki pages (linked), external guides (linked), AI drafts waiting for review, approved
// guides, and guides people write here. Body is markdown for drafts and written guides only.
export const guides = sqliteTable(
	'guides',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		game: text('game').notNull(),
		category: text('category').notNull(), // basics | activities | agents | teams
		label: text('label').notNull(), // SYSTEM | ROUTINE | ENDGAME | PERMANENT | HOW TO PLAY | REVIEW | ROTATION
		title: text('title').notNull(),
		status: text('status').notNull(), // wiki | external | draft | approved | yours
		subjects: text('subjects', { mode: 'json' }).$type<string[]>().notNull().default([]), // agent ids or a mode id
		body: text('body'),
		url: text('url'),
		sourceKey: text('source_key'), // stable key for synced rows (url or draft key), so a resync updates in place
		authorUserId: integer('author_user_id'),
		model: text('model'),
		// What an AI draft was made from (a hash of the kit or team), so an unchanged source is not drafted again.
		sourceHash: text('source_hash'),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull(),
	},
	(t) => [uniqueIndex('guides_source_key').on(t.game, t.sourceKey)],
);

// Review links per agent: a site's review page or a video review. Links only (Prydwen stays link-only).
export const reviews = sqliteTable(
	'reviews',
	{
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		source: text('source').notNull(), // prydwen | zzz-build | youtube
		title: text('title').notNull(),
		url: text('url').notNull(),
	},
	(t) => [primaryKey({ columns: [t.game, t.characterId, t.url] })],
);

// What a Mindscape or signature W-Engine adds to an agent's teams (Phase 9C.5), per agent and investment
// ("M1"…"M6", "W"). The guides-ai job proposes values from the kit text; an admin approves them on the
// Guides page. compareInvestments uses approved values and a flat estimate for the rest.
export const investmentValues = sqliteTable(
	'investment_values',
	{
		game: text('game').notNull(),
		characterId: text('character_id').notNull(),
		investment: text('investment').notNull(), // M1…M6 | W
		gain: real('gain').notNull(), // team score points per endgame team that uses the agent
		why: text('why'),
		source: text('source').notNull(), // ai:<model> | manual
		status: text('status').notNull(), // proposed | approved | rejected
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.characterId, t.investment] })],
);

// ── Phase 9D: completeness ──

// Generic HoYoWiki entries from the menus without a table of their own (gameplay systems, NPCs, districts,
// factions, city, encyclopedia). The Database page groups them into its Systems and NPCs & lore tabs.
export const wikiEntries = sqliteTable(
	'wiki_entries',
	{
		game: text('game').notNull(),
		entryId: text('entry_id').notNull(),
		menuId: integer('menu_id').notNull(),
		kind: text('kind').notNull(), // the menu's label: Resonium, Gear, NPC, District…
		grp: text('grp').notNull(), // systems | lore
		name: text('name').notNull(),
		iconUrl: text('icon_url'),
		imageUrl: text('image_url'), // links to the wiki's picture; never copied
		fields: text('fields', { mode: 'json' }).$type<{ key: string; value: string }[]>().notNull(),
		sections: text('sections', { mode: 'json' }).$type<{ heading: string; text: string }[]>().notNull(),
		provenance: prov(),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.entryId] })],
);

// One Shiyu Defense or Deadly Assault cycle: its dates, stages (with enemies and weaknesses when known)
// and the most used teams while it ran. A cycle closes when the next one starts.
export const endgameCycles = sqliteTable(
	'endgame_cycles',
	{
		game: text('game').notNull(),
		mode: text('mode').notNull(), // shiyu | deadly-assault
		cycleId: text('cycle_id').notNull(), // the official schedule id when an account synced it, else est-<start>
		startAt: text('start_at').notNull(),
		endAt: text('end_at'), // null when no source gave the end yet
		datesFrom: text('dates_from').notNull(), // official | estimate
		buff: text('buff'),
		stages: text('stages', { mode: 'json' })
			.$type<
				{
					stage: string;
					enemies: { name: string; id: string | null; weakness: string[]; resistance: string[] }[];
				}[]
			>()
			.notNull(),
		topTeams: text('top_teams', { mode: 'json' })
			.$type<{ members: string[]; appearance: number; stage: string }[]>()
			.notNull(),
		usageAsOf: text('usage_as_of'),
		closedAt: text('closed_at'),
		updatedAt: now(),
	},
	(t) => [primaryKey({ columns: [t.game, t.mode, t.cycleId] })],
);

// Monthly income from HoYoLAB's ledger (the in-game "diary"): one row per account, month and currency.
export const ledger = sqliteTable(
	'ledger',
	{
		accountId: integer('account_id').notNull(),
		game: text('game').notNull(),
		month: text('month').notNull(), // YYYY-MM
		currency: text('currency').notNull(), // polychrome | tapes
		total: integer('total').notNull(),
		sources: text('sources', { mode: 'json' }).$type<Record<string, number>>().notNull(), // by income source
		fetchedAt: text('fetched_at').notNull(),
	},
	(t) => [primaryKey({ columns: [t.accountId, t.month, t.currency] })],
);

// Read-only share links: a random token that shows one profile's roster and builds without signing in.
export const shareLinks = sqliteTable('share_links', {
	token: text('token').primaryKey(),
	profileId: integer('profile_id').notNull(),
	game: text('game').notNull(),
	createdAt: text('created_at')
		.notNull()
		.$defaultFn(() => new Date().toISOString()),
	revokedAt: text('revoked_at'),
});

// Achievements (optional feature): the list from the wiki and the ones you ticked yourself.
export const achievements = sqliteTable(
	'achievements',
	{
		game: text('game').notNull(),
		id: text('id').notNull(),
		category: text('category').notNull(),
		name: text('name').notNull(),
		grp: text('grp'), // the wiki's group inside the category ("Investigation Zone Adventures")
		description: text('description'),
		rank: text('rank'), // Bronze | Silver | Gold
		provenance: prov(),
	},
	(t) => [primaryKey({ columns: [t.game, t.id] })],
);
export const achievementTicks = sqliteTable(
	'achievement_ticks',
	{
		profileId: integer('profile_id').notNull(),
		game: text('game').notNull(),
		achievementId: text('achievement_id').notNull(),
		doneAt: text('done_at')
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
	},
	(t) => [primaryKey({ columns: [t.profileId, t.game, t.achievementId] })],
);

// ── Phase 12B: desktop and mobile apps ──

// An installed app: its token is 32 random bytes shown once and stored as a SHA-256 hash, like sessions.
export const devices = sqliteTable('devices', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	profileId: integer('profile_id').notNull(),
	name: text('name').notNull(),
	platform: text('platform').notNull(), // windows | macos | linux | android | ios
	tokenHash: text('token_hash').notNull().unique(),
	createdAt: text('created_at')
		.notNull()
		.$defaultFn(() => new Date().toISOString()),
	lastSeenAt: text('last_seen_at'),
});

// Alerts for the apps to show as system notifications (the notifier's "app" delivery).
export const appAlerts = sqliteTable('app_alerts', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	profileId: integer('profile_id').notNull(),
	type: text('type').notNull(),
	title: text('title').notNull(),
	body: text('body').notNull(),
	url: text('url'),
	createdAt: text('created_at')
		.notNull()
		.$defaultFn(() => new Date().toISOString()),
	readAt: text('read_at'),
});

// One-time codes for pairing a phone by QR: 32 random bytes, hashed, single use, five minutes.
export const pairingCodes = sqliteTable('pairing_codes', {
	codeHash: text('code_hash').primaryKey(),
	userId: integer('user_id').notNull(),
	profileId: integer('profile_id').notNull(),
	expiresAt: text('expires_at').notNull(),
	usedAt: text('used_at'),
});

// Phase 12C: offline changes already applied, by the id the device gave each one, with the answer sent.
// A retried batch gets the same answers and changes nothing. Rows older than 30 days are pruned.
export const appliedChanges = sqliteTable('applied_changes', {
	id: text('id').primaryKey(),
	deviceId: integer('device_id').notNull(),
	answer: text('answer', { mode: 'json' }).notNull(),
	createdAt: text('created_at').notNull(),
});
