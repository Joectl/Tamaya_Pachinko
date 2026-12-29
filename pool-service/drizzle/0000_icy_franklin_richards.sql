CREATE TABLE `pools` (
	`id` integer PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`state` text NOT NULL,
	`writer` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `seats` (
	`id` text PRIMARY KEY NOT NULL,
	`seq` integer NOT NULL,
	`collected` integer NOT NULL,
	`receipt` text NOT NULL,
	`allowance` integer NOT NULL,
	`updated` integer NOT NULL
);
