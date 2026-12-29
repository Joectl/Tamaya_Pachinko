CREATE TABLE `match_rooms` (
	`owner` text PRIMARY KEY NOT NULL,
	`session` text NOT NULL,
	`address` text NOT NULL,
	`nickname` text NOT NULL,
	`cabinet` integer NOT NULL,
	`tray` integer NOT NULL,
	`seconds` integer NOT NULL,
	`seats` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `match_rooms_address_unique` ON `match_rooms` (`address`);