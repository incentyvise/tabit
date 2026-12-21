-- Subscriptions from the earlier ping format cannot be converted: receivers must re-subscribe.
DELETE FROM "webhook_subscription";--> statement-breakpoint
ALTER TABLE "webhook_subscription" ADD COLUMN "events" text[];