CREATE TABLE `aa_overrides` (
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`condition` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `character_id`)
);
--> statement-breakpoint
CREATE TABLE `character_tags` (
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`tag` text NOT NULL,
	`origin` text NOT NULL,
	`why` text,
	PRIMARY KEY(`game`, `character_id`, `tag`)
);
--> statement-breakpoint
CREATE TABLE `engine_cache` (
	`profile_id` integer NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`data` text NOT NULL,
	`computed_at` text NOT NULL,
	PRIMARY KEY(`profile_id`, `kind`, `key`)
);
--> statement-breakpoint
CREATE TABLE `materials` (
	`game` text NOT NULL,
	`name` text NOT NULL,
	`activity` text NOT NULL,
	`battery_per_run` integer NOT NULL,
	`drops_per_run` real NOT NULL,
	`confidence` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `name`)
);
--> statement-breakpoint
ALTER TABLE `builds` ADD `main_stats` text;--> statement-breakpoint
ALTER TABLE `builds` ADD `sub_priority` text;--> statement-breakpoint
ALTER TABLE `builds` ADD `skill_priority` text;