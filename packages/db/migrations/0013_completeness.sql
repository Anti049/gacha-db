CREATE TABLE `achievement_ticks` (
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`achievement_id` text NOT NULL,
	`done_at` text NOT NULL,
	PRIMARY KEY(`profile_id`, `game`, `achievement_id`)
);
--> statement-breakpoint
CREATE TABLE `achievements` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`category` text NOT NULL,
	`name` text NOT NULL,
	`grp` text,
	`description` text,
	`rank` text,
	`provenance` text NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `endgame_cycles` (
	`game` text NOT NULL,
	`mode` text NOT NULL,
	`cycle_id` text NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text,
	`dates_from` text NOT NULL,
	`buff` text,
	`stages` text NOT NULL,
	`top_teams` text NOT NULL,
	`usage_as_of` text,
	`closed_at` text,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `mode`, `cycle_id`)
);
--> statement-breakpoint
CREATE TABLE `ledger` (
	`account_id` integer NOT NULL,
	`game` text NOT NULL,
	`month` text NOT NULL,
	`currency` text NOT NULL,
	`total` integer NOT NULL,
	`sources` text NOT NULL,
	`fetched_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `month`, `currency`)
);
--> statement-breakpoint
CREATE TABLE `share_links` (
	`token` text PRIMARY KEY NOT NULL,
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`created_at` text NOT NULL,
	`revoked_at` text
);
--> statement-breakpoint
CREATE TABLE `wiki_entries` (
	`game` text NOT NULL,
	`entry_id` text NOT NULL,
	`menu_id` integer NOT NULL,
	`kind` text NOT NULL,
	`grp` text NOT NULL,
	`name` text NOT NULL,
	`icon_url` text,
	`image_url` text,
	`fields` text NOT NULL,
	`sections` text NOT NULL,
	`provenance` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `entry_id`)
);
