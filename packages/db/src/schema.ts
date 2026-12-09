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
