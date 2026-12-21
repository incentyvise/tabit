ALTER TABLE "webhook_subscription" ADD COLUMN "format" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "webhook_subscription" ADD COLUMN "events" text[];