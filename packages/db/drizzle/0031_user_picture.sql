CREATE TABLE "user_picture" (
	"userId" text PRIMARY KEY NOT NULL,
	"id" text NOT NULL,
	"data" "bytea" NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_picture_id_unique" UNIQUE("id")
);
--> statement-breakpoint
ALTER TABLE "user_picture" ADD CONSTRAINT "user_picture_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;