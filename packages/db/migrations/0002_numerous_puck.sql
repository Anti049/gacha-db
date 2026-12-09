ALTER TABLE `domain_events` ADD `attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `domain_events` ADD `last_error` text;