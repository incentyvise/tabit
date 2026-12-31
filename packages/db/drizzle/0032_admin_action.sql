CREATE TABLE "admin_action" (
	"id" text PRIMARY KEY NOT NULL,
	"adminUserId" text NOT NULL,
	"adminEmail" text NOT NULL,
	"action" text NOT NULL,
	"targetType" text,
	"targetId" text,
	"targetLabel" text,
	"details" jsonb,
	"createdAt" timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX "admin_action_createdAt_idx" ON "admin_action" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "admin_action_target_idx" ON "admin_action" USING btree ("targetType","targetId","createdAt");