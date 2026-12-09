CREATE TABLE `activities` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`reset` text,
	`rewards` text,
	`facts` text DEFAULT '[]' NOT NULL,
	`mode` text,
	`url` text NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `articles` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`source` text NOT NULL,
	`title` text NOT NULL,
	`summary` text,
	`published_at` text,
	`image` text,
	`url` text NOT NULL,
	`mentions` text DEFAULT '[]' NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `guides` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`game` text NOT NULL,
	`category` text NOT NULL,
	`label` text NOT NULL,
	`title` text NOT NULL,
	`status` text NOT NULL,
	`subjects` text DEFAULT '[]' NOT NULL,
	`body` text,
	`url` text,
	`source_key` text,
	`author_user_id` integer,
	`model` text,
	`source_hash` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guides_source_key` ON `guides` (`game`,`source_key`);--> statement-breakpoint
CREATE TABLE `media` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`channel` text,
	`channel_id` text,
	`published_at` text,
	`thumb` text,
	`url` text NOT NULL,
	`mentions` text DEFAULT '[]' NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `outfits` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`character_id` text,
	`name` text NOT NULL,
	`kind` text,
	`description` text,
	`obtain` text,
	`image` text,
	`url` text NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `reviews` (
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`source` text NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	PRIMARY KEY(`game`, `character_id`, `url`)
);
--> statement-breakpoint
CREATE TABLE `story` (
	`game` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`chapter` text,
	`sort` text,
	`summary` text,
	`characters` text DEFAULT '[]' NOT NULL,
	`url` text NOT NULL,
	PRIMARY KEY(`game`, `id`)
);
--> statement-breakpoint
CREATE TABLE `voice_lines` (
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`key` text NOT NULL,
	`group` text NOT NULL,
	`title` text NOT NULL,
	`text` text NOT NULL,
	`audio` text,
	`sort` integer NOT NULL,
	`url` text NOT NULL,
	PRIMARY KEY(`game`, `character_id`, `key`)
);
--> statement-breakpoint
CREATE TABLE `wiki_pages` (
	`game` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`subject_id` text,
	`summary` text,
	`sections` text NOT NULL,
	`facts` text DEFAULT '{}' NOT NULL,
	`revid` integer,
	`url` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `title`)
);
--> statement-breakpoint
-- Full-text search over everything the Search page covers (agents, items, wiki pages, voice lines, story,
-- news, guides, events). Rebuilt by the worker's search job; drizzle has no virtual tables, so it is SQL only.
CREATE VIRTUAL TABLE `search_index` USING fts5(`game` UNINDEXED, `kind` UNINDEXED, `ref` UNINDEXED, `title`, `body`, `url` UNINDEXED, tokenize = 'porter unicode61');
