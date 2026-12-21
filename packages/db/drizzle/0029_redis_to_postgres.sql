-- UNLOGGED: losing counters on a crash only resets rate limits.
CREATE UNLOGGED TABLE "rate_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
-- UNLOGGED: short-lived hints for the webhook sweeper.
CREATE UNLOGGED TABLE "webhook_announced" (
	"seq" bigint PRIMARY KEY NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_notified" (
	"subscriptionId" text NOT NULL,
	"tabId" text NOT NULL,
	"seq" bigint NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_notified_subscriptionId_tabId_pk" PRIMARY KEY("subscriptionId","tabId")
);
--> statement-breakpoint
ALTER TABLE "webhook_notified" ADD CONSTRAINT "webhook_notified_subscriptionId_webhook_subscription_id_fk" FOREIGN KEY ("subscriptionId") REFERENCES "public"."webhook_subscription"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_notified" ADD CONSTRAINT "webhook_notified_tabId_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rate_limit_expiresAt_idx" ON "rate_limit" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "webhook_announced_expiresAt_idx" ON "webhook_announced" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "webhook_notified_updatedAt_idx" ON "webhook_notified" USING btree ("updatedAt");