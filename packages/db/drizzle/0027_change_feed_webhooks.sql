CREATE TABLE "change_log" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"tabId" text NOT NULL,
	"entityType" text NOT NULL,
	"entityId" text NOT NULL,
	"op" text NOT NULL,
	"subjectUserId" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "change_log_meta" (
	"id" text PRIMARY KEY NOT NULL,
	"prunedThroughSeq" bigint DEFAULT 0 NOT NULL,
	"fannedOutSeq" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tab_tombstone" (
	"seq" bigint DEFAULT nextval('change_log_seq_seq') NOT NULL,
	"tabId" text NOT NULL,
	"userId" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "tab_tombstone_tabId_userId_pk" PRIMARY KEY("tabId","userId")
);
--> statement-breakpoint
CREATE TABLE "webhook_delivery" (
	"id" text PRIMARY KEY NOT NULL,
	"subscriptionId" text NOT NULL,
	"eventId" text NOT NULL,
	"tabId" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lastError" text,
	"lastStatusCode" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_subscription" (
	"id" text PRIMARY KEY NOT NULL,
	"clientId" text NOT NULL,
	"userId" text NOT NULL,
	"url" text NOT NULL,
	"secret" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"lastSuccessAt" timestamp,
	"lastFailureAt" timestamp,
	"failureCount" integer DEFAULT 0 NOT NULL,
	"failingSince" timestamp,
	"disabledAt" timestamp,
	"disabledReason" text
);
--> statement-breakpoint
ALTER TABLE "change_log" ADD CONSTRAINT "change_log_tabId_tab_id_fk" FOREIGN KEY ("tabId") REFERENCES "public"."tab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tab_tombstone" ADD CONSTRAINT "tab_tombstone_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_delivery" ADD CONSTRAINT "webhook_delivery_subscriptionId_webhook_subscription_id_fk" FOREIGN KEY ("subscriptionId") REFERENCES "public"."webhook_subscription"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_subscription" ADD CONSTRAINT "webhook_subscription_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "change_log_tabId_seq_idx" ON "change_log" USING btree ("tabId","seq");--> statement-breakpoint
CREATE INDEX "change_log_createdAt_idx" ON "change_log" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "change_log_delete_entity_idx" ON "change_log" USING btree ("entityId") WHERE "change_log"."op" = 'delete';--> statement-breakpoint
CREATE INDEX "change_log_subjectUserId_seq_idx" ON "change_log" USING btree ("subjectUserId","seq");--> statement-breakpoint
CREATE INDEX "tab_tombstone_userId_seq_idx" ON "tab_tombstone" USING btree ("userId","seq");--> statement-breakpoint
CREATE INDEX "webhook_delivery_subscriptionId_createdAt_idx" ON "webhook_delivery" USING btree ("subscriptionId","createdAt");--> statement-breakpoint
CREATE INDEX "webhook_delivery_createdAt_idx" ON "webhook_delivery" USING btree ("createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_subscription_clientId_userId_uidx" ON "webhook_subscription" USING btree ("clientId","userId");--> statement-breakpoint
INSERT INTO "change_log_meta" ("id", "prunedThroughSeq", "fannedOutSeq")
SELECT 'main', 0, COALESCE((SELECT max("seq") FROM "change_log"), 0)
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
-- Membership changes are recorded by the database so every writer is covered,
-- including Postgres cascades (a deleted user leaving their tabs). A tab that
-- is itself being deleted is skipped: its change_log rows go with it, and
-- tab deletion writes tab_tombstone rows instead.
CREATE OR REPLACE FUNCTION "change_log_tab_member"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "change_log" ("tabId", "entityType", "entityId", "op", "subjectUserId")
    VALUES (NEW."tabId", 'membership', NEW."userId", 'upsert', NEW."userId");
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM "tab" WHERE "id" = OLD."tabId") THEN
    INSERT INTO "change_log" ("tabId", "entityType", "entityId", "op", "subjectUserId")
    VALUES (OLD."tabId", 'membership', OLD."userId", 'delete', OLD."userId");
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "change_log_tab_member_ins" AFTER INSERT ON "tab_member"
FOR EACH ROW EXECUTE FUNCTION "change_log_tab_member"();--> statement-breakpoint
CREATE TRIGGER "change_log_tab_member_del" AFTER DELETE ON "tab_member"
FOR EACH ROW EXECUTE FUNCTION "change_log_tab_member"();
--> statement-breakpoint
-- Safety net for hard deletes the app does not perform itself (Postgres
-- cascades, e.g. a deleted user's expenses and settlements). Skipped when the app
-- already recorded the delete in the same transaction, and while the
-- whole tab is being deleted, because its change_log rows cascade away too.
CREATE OR REPLACE FUNCTION "change_log_row_delete"() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "tab" WHERE "id" = OLD."tabId")
     AND NOT EXISTS (
       SELECT 1 FROM "change_log"
       WHERE "entityId" = OLD."id" AND "op" = 'delete' AND "entityType" = TG_ARGV[0]
         AND "createdAt" = now()
     ) THEN
    INSERT INTO "change_log" ("tabId", "entityType", "entityId", "op")
    VALUES (OLD."tabId", TG_ARGV[0], OLD."id", 'delete');
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "change_log_expense_del" AFTER DELETE ON "expense"
FOR EACH ROW EXECUTE FUNCTION "change_log_row_delete"('expense');--> statement-breakpoint
CREATE TRIGGER "change_log_settlement_del" AFTER DELETE ON "settlement"
FOR EACH ROW EXECUTE FUNCTION "change_log_row_delete"('settlement');
