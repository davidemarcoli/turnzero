ALTER TABLE `availability_rule` ADD `interval_weeks` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `availability_rule` ADD `anchor_date` text;