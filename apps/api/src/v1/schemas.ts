import { z } from "zod";
import { API_ERROR_CODES } from "./errors.js";

/**
 * The public contract, written once. Handlers parse requests with these, the
 * OpenAPI document is generated from them, and the contract tests validate
 * real responses against them, so the three cannot drift apart.
 *
 * Responses are strict objects: a field a handler adds without declaring it
 * here fails the tests.
 */

/** Named schemas: they become `components.schemas` in the OpenAPI document. */
export const components = z.registry<{ id: string }>();
const named = <T extends z.ZodType>(id: string, schema: T): T => {
  components.add(schema, { id });
  return schema;
};

// ── Scalars ─────────────────────────────────────────────────────────────────

export const money = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/)
  .describe('Decimal string in the tab\'s currency using its minor unit ("1210.00", "1210" for JPY). Never a float.');
export const currencyCode = z.string().regex(/^[A-Z]{3}$/).describe("ISO 4217 currency code.");
export const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("Calendar day, YYYY-MM-DD, in the viewer's timezone.");
export const timestamp = z.iso.datetime().describe("RFC 3339 instant, UTC.");
const id = z.string().min(1).describe("Opaque identifier. Never reused.");
const version = z
  .string()
  .min(1)
  .describe("Opaque. Changes whenever the entity changes in a way the caller can see; equal versions mean nothing changed.");
const cursor = z.string().min(1).describe("Opaque. Pass it back unchanged.");

// ── Shared objects ──────────────────────────────────────────────────────────

export const Person = named(
  "Person",
  z.strictObject({
    participantId: id.nullable().describe("The person within the tab. Null only when it can no longer be resolved."),
    name: z.string().describe('Display name, resolved live. The caller is always "You".'),
    isMe: z.boolean(),
  }),
);

export const Me = named(
  "Me",
  z.strictObject({
    id,
    name: z.string(),
    currency: currencyCode.nullable().describe("The user's default currency, when set."),
    timezone: z.string().describe("IANA timezone used for calendar dates. UTC when the user has not set one."),
  }),
);

const tabKind = z.enum(["group", "direct"]).describe("`direct` is a 1:1 tab with a friend.");

const tabSummaryShape = {
  id,
  name: z.string().describe("Live display name. For a direct tab, the friend's name."),
  kind: tabKind,
  currency: currencyCode,
  memberCount: z.number().int().min(0),
  expenseCount: z.number().int().min(0),
  lastActivity: timestamp.nullable().describe("Newest expense or settlement; null for an empty tab."),
  balance: money.describe("The caller's net in this tab. Positive: they are owed. Negative: they owe."),
  archived: z.boolean().describe("An owner put this settled tab away for everyone. A new, changed or deleted expense or settlement sets it back to false."),
};

export const TabSummary = named("TabSummary", z.strictObject(tabSummaryShape));

export const TabMember = named(
  "TabMember",
  z.strictObject({
    participantId: id,
    name: z.string(),
    isMe: z.boolean(),
    kind: z.enum(["member", "placeholder"]).describe("A placeholder is a person without a Tab account."),
    balance: money.describe("That person's net in the tab. Positive: they are owed."),
  }),
);

export const Tab = named("Tab", z.strictObject({ ...tabSummaryShape, members: z.array(TabMember) }));

export const TabList = named(
  "TabList",
  z.strictObject({ items: z.array(TabSummary), nextCursor: cursor.nullable() }),
);

// ── Ledger ──────────────────────────────────────────────────────────────────

const splitType = z.string().describe("How the expense is divided, e.g. `equal`, `exact`, `percentage`, `shares`.");

export const LedgerExpense = named(
  "LedgerExpense",
  z.strictObject({
    type: z.literal("expense"),
    id,
    version,
    date: calendarDate,
    description: z.string(),
    total: money,
    currency: currencyCode,
    paidBy: Person,
    myShare: money.describe('The caller\'s part of the total. "0.00" when they paid but are not in the split.'),
    splitType,
    deleted: z.literal(false).describe("Always false here. Deletions arrive as tombstones in the change feed."),
  }),
);

export const LedgerSettlement = named(
  "LedgerSettlement",
  z.strictObject({
    type: z.literal("settlement"),
    id,
    version,
    date: calendarDate,
    amount: money,
    currency: currencyCode,
    from: Person,
    to: Person,
    note: z.string().nullable(),
    deleted: z.literal(false),
  }),
);

export const LedgerItem = named("LedgerItem", z.discriminatedUnion("type", [LedgerExpense, LedgerSettlement]));

export const Ledger = named(
  "Ledger",
  z.strictObject({
    tab: z.strictObject({ id, name: z.string(), kind: tabKind, currency: currencyCode }),
    balance: money.describe("The caller's balance now."),
    balanceAsOf: z
      .strictObject({ date: calendarDate, amount: money })
      .nullable()
      .describe(
        "The balance before `from` (events dated strictly earlier). Null when `from` is omitted. `balanceAsOf.amount` plus the effect of every item from `from` on equals `balance`.",
      ),
    changesCursor: cursor.describe(
      "Position of the change feed read before this snapshot. Start `GET /changes` from the one on the first page; anything that changed since is delivered again.",
    ),
    items: z.array(LedgerItem),
    nextCursor: cursor.nullable(),
  }),
);

// ── Details ─────────────────────────────────────────────────────────────────

const amountPerson = Person.extend({ amount: money });

export const ExpenseDetail = named(
  "ExpenseDetail",
  LedgerExpense.extend({
    tab: z.strictObject({ id, name: z.string() }),
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: Person.nullable().describe("Who entered it, when known."),
    category: z.string().nullable().describe("Reserved: Tab has no categories yet, always null."),
    notes: z.string().nullable().describe("Reserved: Tab has no notes yet, always null."),
    receipt: z.strictObject({ url: z.url() }).nullable().describe("Reserved: Tab has no receipts yet, always null."),
    shares: z.array(amountPerson).describe("Who owes how much. Amounts sum to `total`."),
    payers: z.array(amountPerson).describe("Who paid how much. Amounts sum to `total`."),
  }),
);

export const SettlementDetail = named(
  "SettlementDetail",
  LedgerSettlement.extend({
    tab: z.strictObject({ id, name: z.string() }),
    createdAt: timestamp,
    updatedAt: timestamp,
  }),
);

export const ExpenseBatch = named(
  "ExpenseBatch",
  z.strictObject({
    items: z.array(ExpenseDetail),
    missing: z.array(id).describe("Requested ids that do not exist or that the caller cannot see."),
  }),
);

// ── Change feed ─────────────────────────────────────────────────────────────

export const Change = named(
  "Change",
  z.strictObject({
    kind: z.enum(["expense", "settlement", "tab"]),
    op: z.enum(["created", "updated", "deleted"]),
    id,
    tabId: id,
    version: version.nullable().describe("Null for `deleted`."),
    occurredAt: timestamp,
  }),
);

export const ChangesPage = named(
  "ChangesPage",
  z.strictObject({
    items: z.array(Change),
    nextCursor: cursor.describe("Store this; it never goes backwards."),
    hasMore: z.boolean().describe("Keep calling with `nextCursor` while true."),
  }),
);

// ── Webhooks ────────────────────────────────────────────────────────────────

// Keep in sync with `WEBHOOK_EVENT_TYPES` in packages/services/src/webhook.ts.
export const WEBHOOK_EVENT_TYPES = [
  "expense.created",
  "expense.updated",
  "expense.deleted",
  "settlement.created",
  "settlement.updated",
  "settlement.deleted",
  "tab.created",
  "tab.updated",
  "tab.deleted",
] as const;
export const webhookEventType = z.enum(WEBHOOK_EVENT_TYPES);

const webhookStatus = z.enum(["active", "failing", "disabled"]);

export const WebhookSubscription = named(
  "WebhookSubscription",
  z.strictObject({
    id,
    url: z.url(),
    events: z.array(webhookEventType),
    status: webhookStatus,
    createdAt: timestamp,
    lastDeliveryAt: timestamp.nullable(),
    lastStatus: z.string().nullable().describe("`succeeded`, `retrying`, `failed`, … of the newest delivery."),
  }),
);

export const WebhookSubscriptionSaved = named(
  "WebhookSubscriptionSaved",
  z.strictObject({
    id,
    url: z.url(),
    events: z.array(webhookEventType),
    createdAt: timestamp,
    secret: z.string().nullable().describe("The signing secret. Returned only when the subscription is created."),
  }),
);

export const WebhookSecret = named("WebhookSecret", z.strictObject({ secret: z.string() }));

export const WebhookDelivery = named(
  "WebhookDelivery",
  z.strictObject({
    id,
    eventId: id.describe("`Tab-Event-Id`, stable across retries."),
    tabId: id.nullable(),
    status: z.string().describe("`pending`, `retrying`, `succeeded`, `failed`, `dropped` or `gone`."),
    attempts: z.number().int().min(0),
    lastStatusCode: z.number().int().nullable(),
    lastError: z.string().nullable(),
    createdAt: timestamp,
  }),
);

export const WebhookDeliveryPage = named(
  "WebhookDeliveryPage",
  z.strictObject({ items: z.array(WebhookDelivery), nextCursor: cursor.nullable() }),
);

/** What Tab POSTs to a subscribed URL. */
export const WebhookEvent = named(
  "WebhookEvent",
  z.strictObject({
    id: id.describe("Same as the `Tab-Event-Id` header. De-duplicate on it."),
    type: webhookEventType,
    createdAt: timestamp,
    data: z.strictObject({ tabId: id, entityId: id, version: version.nullable() }),
  }),
);

export const ApiError = named(
  "Error",
  z.strictObject({
    error: z.strictObject({
      code: z.enum(API_ERROR_CODES),
      message: z.string().describe("For humans. Do not parse it."),
      requestId: z.string().describe("Quote it when reporting a problem. Also in `X-Request-Id`."),
      details: z.record(z.string(), z.unknown()).optional(),
    }),
  }),
);

// ── Requests ────────────────────────────────────────────────────────────────

export const limitParam = z.coerce
  .number()
  .int()
  .min(1)
  .max(200)
  .default(50)
  .describe("Page size. Default 50, maximum 200.");
export const cursorParam = cursor.max(512).optional();
const boolParam = (def: "true" | "false") => z.enum(["true", "false"]).default(def).transform((v) => v === "true");

export const TabsQuery = z.object({
  includeDirect: boolParam("false").describe(
    "Include 1:1 tabs with friends (`kind: direct`). Defaults to false: only group tabs are listed unless you ask.",
  ),
  archived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional()
    .describe("`true` lists only archived tabs, `false` only the others. Leave it out to list both."),
  limit: limitParam,
  cursor: cursorParam,
});

/** A real calendar day (not just the right shape), for query parameters. */
const dayParam = z.iso.date().describe("Calendar day, YYYY-MM-DD, in the viewer's timezone.");

export const LedgerQuery = z
  .object({
    from: dayParam.optional().describe("First day to include; also yields `balanceAsOf`."),
    to: dayParam.optional().describe("Last day to include. `balance` stays the balance now."),
    limit: limitParam,
    cursor: cursorParam,
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "`from` must not be after `to`", path: ["from"] });

export const ChangesQuery = z.object({ cursor: cursorParam, limit: limitParam });

export const BatchGetBody = z.strictObject({
  ids: z.array(z.string().min(1)).min(1).max(50).describe("Expense ids, at most 50."),
});

export const WebhookPutBody = z.strictObject({
  url: z.string().min(1).max(2048).describe("HTTPS URL on a host registered for your OAuth client. Must answer the verification challenge."),
  events: z.array(webhookEventType).min(1).optional().describe("Event types to receive. Defaults to all."),
});

export const DeliveriesQuery = z.object({ limit: limitParam, cursor: cursorParam });

// Path parameters
export const TabParams = z.object({ tabId: z.string().min(1) });
export const ExpenseParams = z.object({ expenseId: z.string().min(1) });
export const SettlementParams = z.object({ settlementId: z.string().min(1) });
