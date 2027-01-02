ALTER TABLE "sequenzy_sync" ADD COLUMN "email" text;--> statement-breakpoint
-- Nobody could change their email until now, so everyone's current one is what was sent.
UPDATE "sequenzy_sync" s SET "email" = u."email" FROM "user" u WHERE u."id" = s."userId";
