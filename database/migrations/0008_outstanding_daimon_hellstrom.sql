CREATE TABLE `supportConfig` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agentName` text DEFAULT '在线客服' NOT NULL,
	`avatarUrl` text,
	`status` text DEFAULT 'ONLINE' NOT NULL,
	`welcomeMessage` text DEFAULT '你好，欢迎咨询。请描述你的问题，我们会尽快回复。' NOT NULL,
	`faqJson` text DEFAULT '[]' NOT NULL,
	`isEnabled` integer DEFAULT true NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `supportConversation` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`lastMessagePreview` text,
	`lastMessageAt` integer,
	`unreadForUser` integer DEFAULT 0 NOT NULL,
	`unreadForAdmin` integer DEFAULT 0 NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supportConversation_userId_unique` ON `supportConversation` (`userId`);--> statement-breakpoint
CREATE INDEX `supportConversation_lastMessageAt_idx` ON `supportConversation` (`lastMessageAt`);--> statement-breakpoint
CREATE TABLE `supportMessage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`conversationId` integer NOT NULL,
	`sender` text NOT NULL,
	`content` text NOT NULL,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`conversationId`) REFERENCES `supportConversation`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `supportMessage_conversationId_id_idx` ON `supportMessage` (`conversationId`,`id`);