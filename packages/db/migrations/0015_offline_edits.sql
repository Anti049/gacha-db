CREATE TABLE `applied_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` integer NOT NULL,
	`answer` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `goals` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `goals` ADD `updated_at` text;--> statement-breakpoint
ALTER TABLE `goals` ADD `client_id` text;--> statement-breakpoint
ALTER TABLE `profiles` ADD `settings_meta` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `saved_teams` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `saved_teams` ADD `updated_at` text;--> statement-breakpoint
ALTER TABLE `saved_teams` ADD `client_id` text;--> statement-breakpoint
ALTER TABLE `wishlist` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `wishlist` ADD `updated_at` text;