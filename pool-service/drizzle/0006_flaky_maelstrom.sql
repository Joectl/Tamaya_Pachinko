CREATE TABLE `match_pots` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`session` text NOT NULL,
	`version` integer NOT NULL,
	`state` text NOT NULL,
	`writer` text NOT NULL,
	`updated` integer NOT NULL
);
