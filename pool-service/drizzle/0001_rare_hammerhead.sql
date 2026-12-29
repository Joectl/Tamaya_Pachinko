CREATE TABLE `players` (
	`id` text PRIMARY KEY NOT NULL,
	`state` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`active` text,
	`platform` text,
	`seen` integer DEFAULT 0 NOT NULL,
	`allowance` integer DEFAULT 0 NOT NULL,
	`receipt` text,
	`link` text,
	`deadline` integer,
	`device` text,
	`expires` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `players_link_unique` ON `players` (`link`);--> statement-breakpoint
CREATE UNIQUE INDEX `players_device_unique` ON `players` (`device`);