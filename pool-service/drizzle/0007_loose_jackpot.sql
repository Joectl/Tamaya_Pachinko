CREATE TABLE `match_results` (
	`player` text NOT NULL,
	`room` text NOT NULL,
	`round` text NOT NULL,
	`seat` integer NOT NULL,
	`cabinet` integer NOT NULL,
	`score` integer NOT NULL,
	`won` integer NOT NULL,
	`report` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `match_player_round` ON `match_results` (`player`,`room`,`round`);--> statement-breakpoint
CREATE UNIQUE INDEX `match_round_seat` ON `match_results` (`room`,`round`,`seat`);