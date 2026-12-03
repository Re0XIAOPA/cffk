ALTER TABLE `supportConfig` ADD COLUMN `availabilityNote` text DEFAULT '每日 10:00–22:00 在线' NOT NULL;--> statement-breakpoint
ALTER TABLE `supportConfig` ADD COLUMN `responseNote` text DEFAULT '通常 5 分钟内回复' NOT NULL;
