CREATE TABLE `automation_game_results` (
	`run_id` text NOT NULL,
	`game` text NOT NULL,
	`result` text NOT NULL,
	`duration_s` integer,
	`error` text,
	`screenshots` text DEFAULT '[]' NOT NULL,
	`finished_at` text,
	PRIMARY KEY(`run_id`, `game`)
);
--> statement-breakpoint
CREATE TABLE `automation_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`result` text NOT NULL,
	`trigger` text NOT NULL,
	`error` text
);
--> statement-breakpoint
CREATE TABLE `inventory_proposals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`game` text NOT NULL,
	`material_id` text NOT NULL,
	`count` integer NOT NULL,
	`run_id` text,
	`screenshot` text,
	`status` text DEFAULT 'proposed' NOT NULL,
	`created_at` text NOT NULL
);
