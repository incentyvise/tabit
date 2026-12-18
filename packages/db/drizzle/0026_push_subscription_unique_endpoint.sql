-- The same browser could be stored more than once, even for different accounts.
-- Keep the newest row: that's who is signed in there.
DELETE FROM "push_subscription" "old"
USING "push_subscription" "new"
WHERE "old"."endpoint" = "new"."endpoint"
  AND ("old"."createdAt", "old"."id") < ("new"."createdAt", "new"."id");--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_endpoint_unique" UNIQUE("endpoint");
