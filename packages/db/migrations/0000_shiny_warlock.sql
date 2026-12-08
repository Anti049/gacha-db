CREATE TABLE `accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`provider` text NOT NULL,
	`game` text,
	`uid` text,
	`secret` blob,
	`last_sync_at` text,
	`status` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `alert_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`event_type` text NOT NULL,
	`channels` text NOT NULL,
	`enabled` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `announcements` (
	`game` text NOT NULL,
	`post_id` text NOT NULL,
	`kind` text NOT NULL,
	`subject` text NOT NULL,
	`character_name` text,
	`posted_at` text NOT NULL,
	`provenance` text NOT NULL,
	PRIMARY KEY(`game`, `post_id`)
);
--> statement-breakpoint
CREATE TABLE `banners` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`channel_name` text NOT NULL,
	`kind` text NOT NULL,
	`featured_ids` text NOT NULL,
	`featured_a` text NOT NULL,
	`start_at` text,
	`end_at` text NOT NULL,
	`is_rerun` integer NOT NULL,
	`version` text NOT NULL,
	`provenance` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `characters` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`rarity` text NOT NULL,
	`role` text NOT NULL,
	`attribute` text NOT NULL,
	`attribute_variant` text,
	`faction` text,
	`icon_url` text,
	`released` integer NOT NULL,
	`kit` text,
	`provenance` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `checkins` (
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`day` text NOT NULL,
	`result` text NOT NULL,
	`reward` text,
	PRIMARY KEY(`profile_id`, `game`, `day`)
);
--> statement-breakpoint
CREATE TABLE `codes` (
	`game` text NOT NULL,
	`code` text NOT NULL,
	`rewards` text NOT NULL,
	`first_seen` text NOT NULL,
	`expired_at` text,
	`provenance` text NOT NULL,
	PRIMARY KEY(`game`, `code`)
);
--> statement-breakpoint
CREATE TABLE `domain_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` text NOT NULL,
	`processed_at` text
);
--> statement-breakpoint
CREATE TABLE `events` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`start_at` text,
	`end_at` text NOT NULL,
	`requirements` text,
	`reward_types` text NOT NULL,
	`currency_amount` integer,
	`currency_confidence` text,
	`provenance` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`target` text NOT NULL,
	`due_at` text
);
--> statement-breakpoint
CREATE TABLE `inventory` (
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`material_id` text NOT NULL,
	`count` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`profile_id`, `game`, `material_id`)
);
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`status` text NOT NULL,
	`error` text,
	`stats` text
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`settings` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pulls` (
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`gacha_id` text NOT NULL,
	`banner_type` text NOT NULL,
	`item_id` text NOT NULL,
	`name` text NOT NULL,
	`rarity` text NOT NULL,
	`time` text NOT NULL,
	PRIMARY KEY(`profile_id`, `game`, `gacha_id`)
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`endpoint` text NOT NULL,
	`keys` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE TABLE `roster` (
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`level` integer,
	`rank` integer,
	`weapon_id` text,
	`weapon_rank` integer,
	`gear` text,
	`source` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`profile_id`, `game`, `character_id`)
);
--> statement-breakpoint
CREATE TABLE `rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`game` text NOT NULL,
	`kind` text NOT NULL,
	`a` text NOT NULL,
	`b` text,
	`points` integer NOT NULL,
	`why` text NOT NULL,
	`status` text NOT NULL,
	`origin` text NOT NULL,
	`quote` text,
	`provenance` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `saved_teams` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`members` text NOT NULL,
	`buddy` text,
	`assigned_to` text,
	`score` integer
);
--> statement-breakpoint
CREATE TABLE `sent_alerts` (
	`key` text PRIMARY KEY NOT NULL,
	`sent_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`key` text NOT NULL,
	`fetched_at` text NOT NULL,
	`sha256` text NOT NULL,
	`body` blob NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `snap_src_hash` ON `snapshots` (`source`,`key`,`sha256`);--> statement-breakpoint
CREATE TABLE `source_health` (
	`source` text PRIMARY KEY NOT NULL,
	`last_ok` text,
	`last_error` text,
	`last_error_at` text,
	`status` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `team_usage` (
	`game` text NOT NULL,
	`mode` text NOT NULL,
	`stage` text NOT NULL,
	`members` text NOT NULL,
	`appearance` real NOT NULL,
	`avg_score` integer,
	`as_of` text NOT NULL,
	`provenance` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tiers` (
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`tier` text NOT NULL,
	`role` text NOT NULL,
	`as_of` text NOT NULL,
	`provenance` text NOT NULL,
	PRIMARY KEY(`game`, `character_id`, `as_of`)
);
--> statement-breakpoint
CREATE TABLE `weapons` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`rarity` text NOT NULL,
	`role` text NOT NULL,
	`signature_for` text,
	`icon_url` text,
	`provenance` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `wishlist` (
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`wanted` integer NOT NULL,
	`planned` integer NOT NULL,
	`with_weapon` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`profile_id`, `game`, `character_id`)
);
