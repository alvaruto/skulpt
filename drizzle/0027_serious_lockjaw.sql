ALTER TABLE `workout_exercise` ADD `prescribed_sets` integer;--> statement-breakpoint
ALTER TABLE `workout_exercise` ADD `prescribed_load` real;--> statement-breakpoint
ALTER TABLE `workout_exercise` ADD `progression_reason` text;--> statement-breakpoint
ALTER TABLE `workout_exercise` ADD `rebase_confirmed` integer;--> statement-breakpoint
ALTER TABLE `routine_exercise` DROP COLUMN `rep_min`;--> statement-breakpoint
ALTER TABLE `routine_exercise` DROP COLUMN `rep_max`;--> statement-breakpoint
ALTER TABLE `routine_exercise` DROP COLUMN `rir_min`;--> statement-breakpoint
ALTER TABLE `routine_exercise` DROP COLUMN `rir_max`;--> statement-breakpoint
ALTER TABLE `routine_set` DROP COLUMN `weight`;