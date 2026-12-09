CREATE TABLE `assets` (
	`hash` text PRIMARY KEY NOT NULL,
	`original_name` text,
	`width` integer,
	`height` integer,
	`uploaded_by` integer,
	`uploaded_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`action` text NOT NULL,
	`game` text,
	`kind` text,
	`entity_id` text,
	`before` text,
	`after` text,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `data_gaps` (
	`key` text PRIMARY KEY NOT NULL,
	`game` text NOT NULL,
	`kind` text NOT NULL,
	`entity_id` text,
	`reason` text NOT NULL,
	`detected_at` text NOT NULL,
	`resolved_at` text
);
--> statement-breakpoint
CREATE TABLE `manual_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`game` text NOT NULL,
	`kind` text NOT NULL,
	`entity_id` text NOT NULL,
	`fields` text NOT NULL,
	`mode` text NOT NULL,
	`note` text,
	`created_by` integer,
	`created_at` text NOT NULL,
	`retired_at` text
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id_hash` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_name_unique` ON `users` (`name`);--> statement-breakpoint
ALTER TABLE `profiles` ADD `owner_user_id` integer;--> statement-breakpoint
ALTER TABLE `source_health` ADD `failures` integer DEFAULT 0 NOT NULL;