CREATE TABLE `account_state` (
	`account_id` integer NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`fetched_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `kind`)
);
--> statement-breakpoint
CREATE TABLE `endgame_runs` (
	`account_id` integer NOT NULL,
	`game` text NOT NULL,
	`mode` text NOT NULL,
	`cycle_id` text NOT NULL,
	`start_at` text,
	`end_at` text,
	`summary` text NOT NULL,
	`detail` text,
	`fetched_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `mode`, `cycle_id`)
);
--> statement-breakpoint
CREATE TABLE `redeemed` (
	`account_id` integer NOT NULL,
	`code` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`at` text NOT NULL,
	PRIMARY KEY(`account_id`, `code`)
);
--> statement-breakpoint
ALTER TABLE `accounts` ADD `nickname` text;--> statement-breakpoint
ALTER TABLE `accounts` ADD `server` text;--> statement-breakpoint
ALTER TABLE `accounts` ADD `level` integer;