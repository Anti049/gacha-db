CREATE TABLE `investment_values` (
	`game` text NOT NULL,
	`character_id` text NOT NULL,
	`investment` text NOT NULL,
	`gain` real NOT NULL,
	`why` text,
	`source` text NOT NULL,
	`status` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`game`, `character_id`, `investment`)
);
