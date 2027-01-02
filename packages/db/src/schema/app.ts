import {
  pgTable,
  text,
  timestamp,
  date,
  decimal,
  boolean,
  integer,
  primaryKey,
  jsonb,
  index,
  uniqueIndex,
  foreignKey,
  bigserial,
  bigint,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createId } from "shared";
import { user } from "./auth.js";

/**
 * Where a write came from. Null = the Tab app itself. `mcp` = an MCP client
 * (Claude, ChatGPT, …) acting for the user; the client name is snapshotted at
 * write time so "Added via MCP · Claude" survives the client being removed.
 */
const sourceColumns = () => ({
  /** null (app) | mcp */
  source: text("source"),
  /** OAuth client_id of the MCP client, when source = mcp. */
  sourceClientId: text("sourceClientId"),
  /** Display name of the MCP client at write time. */
  sourceClientName: text("sourceClientName"),
});

export const friendRequest = pgTable("friend_request", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  fromUserId: text("fromUserId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  toUserId: text("toUserId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"), // pending | accepted | rejected
  createdAt: timestamp("createdAt").notNull().defaultNow(),
});

export const pendingFriend = pgTable("pending_friend", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  token: text("token").notNull().unique(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
});

export const tab = pgTable("tab", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  name: text("name").notNull(),
  isDirect: boolean("isDirect").notNull().default(false),
  currency: text("currency").notNull().default("USD"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  /** Set by a member once the tab is settled. Any later entry clears it (see `recordChanges`). */
  archivedAt: timestamp("archivedAt"),
});

export const tabMember = pgTable(
  "tab_member",
  {
    tabId: text("tabId")
      .notNull()
      .references(() => tab.id, { onDelete: "cascade" }),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
  },
  (t) => [primaryKey({ columns: [t.tabId, t.userId] })],
);

/** Ledger identity for tab members and placeholders (split/settle/payer). */
export const tabParticipant = pgTable(
  "tab_participant",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tabId: text("tabId")
      .notNull()
      .references(() => tab.id, { onDelete: "cascade" }),
    /** member | placeholder */
    kind: text("kind").notNull(),
    userId: text("userId").references(() => user.id, { onDelete: "cascade" }),
    displayName: text("displayName").notNull(),
    createdByUserId: text("createdByUserId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mergedIntoParticipantId: text("mergedIntoParticipantId"),
    mergedAt: timestamp("mergedAt"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (t) => [
    index("tab_participant_tabId_idx").on(t.tabId),
    uniqueIndex("tab_participant_tabId_userId_uidx").on(t.tabId, t.userId),
    foreignKey({
      columns: [t.mergedIntoParticipantId],
      foreignColumns: [t.id],
      name: "tab_participant_merged_into_fk",
    }).onDelete("set null"),
  ],
);

/** Tab-level activity (e.g. placeholder merge) for the global activity feed. */
export const tabEvent = pgTable(
  "tab_event",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tabId: text("tabId")
      .notNull()
      .references(() => tab.id, { onDelete: "cascade" }),
    /** placeholder_merged | ... */
    type: text("type").notNull(),
    performedByUserId: text("performedByUserId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (t) => [
    index("tab_event_tabId_createdAt_idx").on(t.tabId, t.createdAt),
  ],
);

/** Recurring expense template and schedule (cron posts expenses from template). */
export const recurringExpenseRule = pgTable(
  "recurring_expense_rule",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tabId: text("tabId")
      .notNull()
      .references(() => tab.id, { onDelete: "cascade" }),
    ownerUserId: text("ownerUserId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** active | paused_user | paused_needs_fix */
    status: text("status").notNull().default("active"),
    /** Discriminated schedule JSON (interval_days | monthly_nth | weekly). */
    schedule: jsonb("schedule").notNull(),
    /** Frozen expense fields: amount, currency, description, paidById or paidByParticipantId, splitType, splits?, participantIds?. */
    template: jsonb("template").notNull(),
    startsOn: date("startsOn", { mode: "string" }).notNull(),
    endsOn: date("endsOn", { mode: "string" }),
    maxCount: integer("maxCount"),
    postedCount: integer("postedCount").notNull().default(0),
    /** Next calendar date (YYYY-MM-DD in owner TZ) when a post may run. */
    nextDueKey: text("nextDueKey").notNull(),
    pausedAt: timestamp("pausedAt"),
    ...sourceColumns(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (t) => [
    index("recurring_expense_rule_tabId_idx").on(t.tabId),
    index("recurring_expense_rule_ownerUserId_idx").on(t.ownerUserId),
    index("recurring_expense_rule_status_nextDueKey_idx").on(t.status, t.nextDueKey),
  ],
);

export const expense = pgTable(
  "expense",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    tabId: text("tabId")
      .notNull()
      .references(() => tab.id, { onDelete: "cascade" }),
    paidById: text("paidById").references(() => user.id, { onDelete: "cascade" }),
    paidByParticipantId: text("paidByParticipantId").references(() => tabParticipant.id, {
      onDelete: "restrict",
    }),
    recurringRuleId: text("recurringRuleId").references(() => recurringExpenseRule.id, {
      onDelete: "set null",
    }),
    /** Tab-currency total (ledger / splits). */
    amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
    /** ISO currency code for the amount the user entered. */
    currency: text("currency").notNull().default("USD"),
    /** Amount in `currency` (user input). */
    originalAmount: decimal("originalAmount", { precision: 12, scale: 2 }).notNull(),
    description: text("description").notNull(),
    splitType: text("splitType").notNull().default("equal"),
    expenseDate: timestamp("expenseDate").notNull().defaultNow(),
    ...sourceColumns(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    deletedAt: timestamp("deletedAt"),
  },
  (t) => [
    index("expense_tabId_expenseDate_idx").on(t.tabId, t.expenseDate),
    index("expense_tabId_deletedAt_idx").on(t.tabId, t.deletedAt),
    index("expense_recurringRuleId_idx").on(t.recurringRuleId),
  ],
);

/** One row per posted occurrence; unique (ruleId, occurrenceKey) for idempotency. */
export const recurringExpenseOccurrence = pgTable(
  "recurring_expense_occurrence",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    ruleId: text("ruleId")
      .notNull()
      .references(() => recurringExpenseRule.id, { onDelete: "cascade" }),
    occurrenceKey: text("occurrenceKey").notNull(),
    expenseId: text("expenseId").references(() => expense.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("recurring_expense_occurrence_ruleId_occurrenceKey_uidx").on(
      t.ruleId,
      t.occurrenceKey,
    ),
  ],
);

/** Cached Frankfurter rate snapshots (ECB date + base). */
export const fxRateSnapshot = pgTable(
  "fx_rate_snapshot",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    rateDate: date("rateDate", { mode: "string" }).notNull(),
    base: text("base").notNull(),
    rates: jsonb("rates").notNull().$type<Record<string, number>>(),
    fetchedAt: timestamp("fetchedAt").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("fx_rate_snapshot_rateDate_base_idx").on(t.rateDate, t.base),
  ],
);

export const expenseReaction = pgTable(
  "expense_reaction",
  {
    expenseId: text("expenseId")
      .notNull()
      .references(() => expense.id, { onDelete: "cascade" }),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.expenseId, t.userId] })],
);

export const expenseSplit = pgTable("expense_split", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  expenseId: text("expenseId")
    .notNull()
    .references(() => expense.id, { onDelete: "cascade" }),
  userId: text("userId").references(() => user.id, { onDelete: "cascade" }),
  participantId: text("participantId").references(() => tabParticipant.id, {
    onDelete: "restrict",
  }),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  /** Percent or share count for splitType percent/shares; null for equal/custom. */
  weight: decimal("weight", { precision: 10, scale: 6 }),
});

export const pendingTabInvite = pgTable("pending_tab_invite", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  token: text("token").notNull().unique(),
  tabId: text("tabId")
    .notNull()
    .references(() => tab.id, { onDelete: "cascade" }),
  createdByUserId: text("createdByUserId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
});

export const tabInviteRequest = pgTable("tab_invite_request", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  tabId: text("tabId")
    .notNull()
    .references(() => tab.id, { onDelete: "cascade" }),
  fromUserId: text("fromUserId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  toUserId: text("toUserId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"), // pending | accepted | rejected
  createdAt: timestamp("createdAt").notNull().defaultNow(),
});

export const settlement = pgTable("settlement", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  tabId: text("tabId")
    .notNull()
    .references(() => tab.id, { onDelete: "cascade" }),
  /** Null when the payer side is a placeholder participant (see `fromParticipantId`). */
  fromUserId: text("fromUserId").references(() => user.id, { onDelete: "cascade" }),
  /** Null when the payee side is a placeholder participant (see `toParticipantId`). */
  toUserId: text("toUserId").references(() => user.id, { onDelete: "cascade" }),
  fromParticipantId: text("fromParticipantId").references(() => tabParticipant.id, {
    onDelete: "restrict",
  }),
  toParticipantId: text("toParticipantId").references(() => tabParticipant.id, {
    onDelete: "restrict",
  }),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  /** When set, payment was entered in this currency; `originalAmount` is the entered total. */
  currency: text("currency"),
  originalAmount: decimal("originalAmount", { precision: 12, scale: 2 }),
  /** Calendar date of the payment (used for ordering and FX). */
  settlementDate: timestamp("settlementDate").notNull(),
  ...sourceColumns(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
});

export const expenseAuditLog = pgTable("expense_audit_log", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  expenseId: text("expenseId").notNull(), // No FK - audit persists after expense delete
  tabId: text("tabId")
    .notNull()
    .references(() => tab.id, { onDelete: "cascade" }),
  action: text("action").notNull(), // create | update | delete | placeholder_merge | ...
  performedById: text("performedById")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  ...sourceColumns(),
  performedAt: timestamp("performedAt").notNull().defaultNow(),
  changes: jsonb("changes"), // for updates: { amount: { from, to }, description: { from, to }, ... }
});

export const settlementAuditLog = pgTable("settlement_audit_log", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  settlementId: text("settlementId")
    .notNull()
    .references(() => settlement.id, { onDelete: "cascade" }),
  tabId: text("tabId")
    .notNull()
    .references(() => tab.id, { onDelete: "cascade" }),
  action: text("action").notNull().default("create"),
  performedById: text("performedById")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  ...sourceColumns(),
  performedAt: timestamp("performedAt").notNull().defaultNow(),
  changes: jsonb("changes"),
});

export const pushSubscription = pgTable("push_subscription", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => createId()),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  /** One browser on one device, so it belongs to one account at a time. */
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("userAgent"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
});

export const userPreference = pgTable(
  "user_preference",
  {
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value").notNull(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/** One row per AI-assisted call (voice/text expense entry) for admin usage stats. */
export const aiUsageEvent = pgTable(
  "ai_usage_event",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** add_expense | ... */
    feature: text("feature").notNull(),
    /** success | low_confidence | parse_error | error */
    outcome: text("outcome").notNull(),
    model: text("model").notNull(),
    inputChars: integer("inputChars").notNull(),
    inputTokens: integer("inputTokens"),
    outputTokens: integer("outputTokens"),
    latencyMs: integer("latencyMs").notNull(),
    confidence: decimal("confidence", { precision: 4, scale: 3 }),
    expenseId: text("expenseId"),
    errorMessage: text("errorMessage"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (t) => [
    index("ai_usage_event_createdAt_idx").on(t.createdAt),
    index("ai_usage_event_userId_createdAt_idx").on(t.userId, t.createdAt),
  ],
);

/**
 * Durable, ordered record of ledger changes, written in the same transaction
 * as the mutation. Clients read it through the `get_changes` MCP tool. Rows
 * say *what* changed, never the content: readers load the current state.
 */
export const changeLog = pgTable(
  "change_log",
  {
    /** Global, strictly increasing position. */
    seq: bigserial("seq", { mode: "number" }).primaryKey(),
    tabId: text("tabId")
      .notNull()
      .references(() => tab.id, { onDelete: "cascade" }),
    /** expense | settlement | tab | membership */
    entityType: text("entityType").notNull(),
    /** Expense, settlement or tab id; the participant id for membership. */
    entityId: text("entityId").notNull(),
    /** upsert | delete */
    op: text("op").notNull(),
    /** membership rows: the user who joined or lost access. */
    subjectUserId: text("subjectUserId"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (t) => [
    index("change_log_tabId_seq_idx").on(t.tabId, t.seq),
    index("change_log_createdAt_idx").on(t.createdAt),
    index("change_log_subjectUserId_seq_idx").on(t.subjectUserId, t.seq),
    // Lets the row-delete trigger find "already recorded" cheaply on bulk deletes.
    index("change_log_delete_entity_idx")
      .on(t.entityId)
      .where(sql`${t.op} = 'delete'`),
  ],
);

/** Single-row bookkeeping for the change feed (`id = 'main'`). */
export const changeLogMeta = pgTable("change_log_meta", {
  id: text("id").primaryKey(),
  /** Highest seq removed by pruning; cursors below it are expired. */
  prunedThroughSeq: bigint("prunedThroughSeq", { mode: "number" }).notNull().default(0),
  /** Highest seq whose webhook fan-out has been enqueued. */
  fannedOutSeq: bigint("fannedOutSeq", { mode: "number" }).notNull().default(0),
});

/**
 * Left behind when a tab is deleted, because `change_log` rows go with the
 * tab. Shares the `change_log` sequence so feeds stay ordered.
 */
export const tabTombstone = pgTable(
  "tab_tombstone",
  {
    seq: bigint("seq", { mode: "number" })
      .notNull()
      .default(sql`nextval('change_log_seq_seq')`),
    tabId: text("tabId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.tabId, t.userId] }),
    index("tab_tombstone_userId_seq_idx").on(t.userId, t.seq),
  ],
);

/** One webhook URL per (OAuth client, user). Pings carry no ledger data. */
export const webhookSubscription = pgTable(
  "webhook_subscription",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    clientId: text("clientId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** AES-256-GCM encrypted signing secret (`v1:iv:tag:ciphertext`, base64url). */
    secret: text("secret").notNull(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    lastSuccessAt: timestamp("lastSuccessAt"),
    lastFailureAt: timestamp("lastFailureAt"),
    failureCount: integer("failureCount").notNull().default(0),
    /** Start of the current unbroken run of failures. */
    failingSince: timestamp("failingSince"),
    disabledAt: timestamp("disabledAt"),
    disabledReason: text("disabledReason"),
    /** Subscribed event types; null = all. */
    events: text("events").array(),
  },
  (t) => [uniqueIndex("webhook_subscription_clientId_userId_uidx").on(t.clientId, t.userId)],
);

/** Debugging and admin view of recent deliveries; pruned after 14 days. */
export const webhookDelivery = pgTable(
  "webhook_delivery",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    subscriptionId: text("subscriptionId")
      .notNull()
      .references(() => webhookSubscription.id, { onDelete: "cascade" }),
    eventId: text("eventId").notNull(),
    tabId: text("tabId"),
    /** pending | succeeded | retrying | failed | gone */
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("lastError"),
    lastStatusCode: integer("lastStatusCode"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (t) => [
    index("webhook_delivery_subscriptionId_createdAt_idx").on(t.subscriptionId, t.createdAt),
    index("webhook_delivery_createdAt_idx").on(t.createdAt),
  ],
);

/**
 * Fixed-window rate-limit and cooldown counters (`queue` package). UNLOGGED in
 * the migration: a crash only resets counters. Expired rows are pruned by an api cron.
 */
export const rateLimit = pgTable(
  "rate_limit",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (t) => [index("rate_limit_expiresAt_idx").on(t.expiresAt)],
);

/** Highest change seq a webhook subscription was pinged about, per tab. */
export const webhookNotified = pgTable(
  "webhook_notified",
  {
    subscriptionId: text("subscriptionId")
      .notNull()
      .references(() => webhookSubscription.id, { onDelete: "cascade" }),
    tabId: text("tabId")
      .notNull()
      .references(() => tab.id, { onDelete: "cascade" }),
    seq: bigint("seq", { mode: "number" }).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.subscriptionId, t.tabId] }),
    index("webhook_notified_updatedAt_idx").on(t.updatedAt),
  ],
);

/**
 * Change seqs fanned out right after commit, so the sweeper skips them.
 * UNLOGGED in the migration; rows live 10 minutes.
 */
export const webhookAnnounced = pgTable(
  "webhook_announced",
  {
    seq: bigint("seq", { mode: "number" }).primaryKey(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (t) => [index("webhook_announced_expiresAt_idx").on(t.expiresAt)],
);

/**
 * Big changes shown with a card and, usually, a notification. A draft until it
 * is published, which happens once.
 */
export const changelogAnnouncement = pgTable("changelog_announcement", {
  /** `id` in `packages/shared/src/changelog.ts`. */
  changeId: text("changeId").primaryKey(),
  /** The feature in a few words, after "New: ". */
  name: text("name").notNull(),
  text: text("text").notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp("publishedAt", { withTimezone: true }),
  publishedBy: text("publishedBy").references(() => user.id, { onDelete: "set null" }),
  /** How many people a notification was queued for. Null when it's only the card. */
  recipients: integer("recipients"),
});

/**
 * What the optional Sequenzy sync last sent about each person, so a run sends
 * only changes. Empty on servers that don't use the sync.
 */
export const sequenzySync = pgTable("sequenzy_sync", {
  userId: text("userId")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Hash of the profile Sequenzy has. */
  profileHash: text("profileHash").notNull(),
  /** The address Sequenzy has, to notice when someone changes theirs. */
  email: text("email"),
  /** Events up to here were sent. Null until the first batch goes through. */
  eventsThrough: timestamp("eventsThrough"),
  /** Set when the contact was deleted in Sequenzy. It is never created again. */
  removedAt: timestamp("removedAt"),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
});

/**
 * What admins did in the admin console, and their notes. No foreign keys: the
 * record outlives the admin and whatever it was about.
 */
export const adminAction = pgTable(
  "admin_action",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    adminUserId: text("adminUserId").notNull(),
    adminEmail: text("adminEmail").notNull(),
    /** ban | unban | impersonate | note | retry_job | ... */
    action: text("action").notNull(),
    /** user | tab | expense | app | webhook | job | queue | ... */
    targetType: text("targetType"),
    targetId: text("targetId"),
    /** Name or email of the target at the time. */
    targetLabel: text("targetLabel"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: timestamp("createdAt")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index("admin_action_createdAt_idx").on(t.createdAt),
    index("admin_action_target_idx").on(t.targetType, t.targetId, t.createdAt),
  ],
);
