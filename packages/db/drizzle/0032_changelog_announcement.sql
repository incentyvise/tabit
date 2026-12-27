CREATE TABLE "changelog_announcement" (
	"changeId" text PRIMARY KEY NOT NULL,
	"sentBy" text,
	"sentAt" timestamp with time zone DEFAULT now() NOT NULL,
	"recipients" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "changelog_announcement" ADD CONSTRAINT "changelog_announcement_sentBy_user_id_fk" FOREIGN KEY ("sentBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;