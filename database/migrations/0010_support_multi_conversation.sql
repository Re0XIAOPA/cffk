DROP INDEX `supportConversation_userId_unique`;--> statement-breakpoint
CREATE INDEX `supportConversation_userId_idx` ON `supportConversation` (`userId`);--> statement-breakpoint
ALTER TABLE `supportConfig` ADD COLUMN `autoCloseMinutes` integer DEFAULT 120 NOT NULL;
