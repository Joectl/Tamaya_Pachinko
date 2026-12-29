CREATE TABLE `admin_changes` (
	`ticket` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`target` text NOT NULL,
	`before_units` integer NOT NULL,
	`after_units` integer NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `players` ADD `edited_balance` integer;