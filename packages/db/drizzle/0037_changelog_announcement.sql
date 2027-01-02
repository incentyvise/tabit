CREATE TABLE "changelog_announcement" (
	"changeId" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"text" text NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"publishedAt" timestamp with time zone,
	"publishedBy" text,
	"recipients" integer
);
--> statement-breakpoint
ALTER TABLE "changelog_announcement" ADD CONSTRAINT "changelog_announcement_publishedBy_user_id_fk" FOREIGN KEY ("publishedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;