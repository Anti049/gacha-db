CREATE TABLE `builds` (
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`weapons` text NOT NULL,
	`disc_sets` text NOT NULL,
	`materials` text NOT NULL,
	`provenance` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `character_id`)
);
--> statement-breakpoint
CREATE TABLE `catalog` (
	`game` text NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`rarity` text,
	`icon_url` text,
	`data` text NOT NULL,
	`provenance` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `kind`, `id`)
);
--> statement-breakpoint
CREATE TABLE `versions` (
	`game` text NOT NULL,
	`version` text NOT NULL,
	`update_at` text NOT NULL,
	`provenance` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `version`)
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_team_usage` (
	`game` text NOT NULL,
	`mode` text NOT NULL,
	`stage` text NOT NULL,
	`members` text NOT NULL,
	`appearance` real NOT NULL,
	`avg_score` integer,
	`as_of` text NOT NULL,
	`provenance` text NOT NULL,
	PRIMARY KEY(`game`, `mode`, `stage`, `members`, `as_of`)
);
--> statement-breakpoint
INSERT INTO `__new_team_usage`("game", "mode", "stage", "members", "appearance", "avg_score", "as_of", "provenance") SELECT "game", "mode", "stage", "members", "appearance", "avg_score", "as_of", "provenance" FROM `team_usage`;--> statement-breakpoint
DROP TABLE `team_usage`;--> statement-breakpoint
ALTER TABLE `__new_team_usage` RENAME TO `team_usage`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `codes` ADD `missed_runs` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `weapons` ADD `version` text;--> statement-breakpoint
ALTER TABLE `weapons` ADD `effect_name` text;--> statement-breakpoint
ALTER TABLE `weapons` ADD `effect` text;--> statement-breakpoint
ALTER TABLE `weapons` ADD `refinements` text;--> statement-breakpoint
ALTER TABLE `weapons` ADD `stats` text;