CREATE TABLE "sequenzy_sync" (
	"userId" text PRIMARY KEY NOT NULL,
	"profileHash" text NOT NULL,
	"eventsThrough" timestamp,
	"removedAt" timestamp,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sequenzy_sync" ADD CONSTRAINT "sequenzy_sync_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;