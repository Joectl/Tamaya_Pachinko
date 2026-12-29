CREATE TABLE `key_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text,
	`challenge` text NOT NULL,
	`kind` text NOT NULL,
	`expires` integer NOT NULL,
	`verified` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `key_checks_code_unique` ON `key_checks` (`code`);--> statement-breakpoint
CREATE TABLE `security_keys` (
	`account` text PRIMARY KEY NOT NULL,
	`credential` text NOT NULL,
	`public_key` text NOT NULL,
	`counter` integer NOT NULL,
	`registered` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `security_keys_credential_unique` ON `security_keys` (`credential`);--> statement-breakpoint
ALTER TABLE `accounts` ADD `role` text DEFAULT 'user' NOT NULL;