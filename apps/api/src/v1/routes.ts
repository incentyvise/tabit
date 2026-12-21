import { toApiChanges, ledgerSync, LedgerSyncError, user as userData } from "data";
import { webhookService } from "services";
import { API_EXPENSES_READ_SCOPE, API_TABS_READ_SCOPE, API_WEBHOOKS_SCOPE, hasScope } from "auth";
import { ApiError } from "./errors.js";
import { route, type RouteDef } from "./registry.js";
import * as s from "./schemas.js";

const errorDoc = (status: number, description: string) => ({ status, description, schema: s.ApiError });
const unauthorized = errorDoc(401, "Missing, invalid or expired access token, or the user disconnected the app.");
const insufficientScope = errorDoc(403, "The token lacks the scope this endpoint needs.");
const rateLimited = errorDoc(429, "Rate limit exceeded. See `Retry-After`.");
const notFound = (what: string) => errorDoc(404, `${what} not found, or not visible to the caller.`);
const invalid = errorDoc(400, "A parameter or the body is invalid.");
const notModified = { status: 304, description: "`If-None-Match` matched the current `ETag`." } as const;

/** Maps a failure from the sync layer to the API's typed errors. */
function fromSync(e: unknown): never {
  if (e instanceof LedgerSyncError) {
    switch (e.code) {
      case "not_found":
      case "forbidden": // never confirm that something exists but is not theirs
        throw new ApiError("not_found", "Not found.");
      case "cursor_expired":
        throw new ApiError(
          "cursor_expired",
          "That cursor is older than the retained change history. Do a full resync: read the ledgers again and start a new cursor.",
        );
      case "invalid_cursor":
        throw new ApiError("invalid_cursor", "That cursor is not valid.");
    }
  }
  throw e;
}

async function sync<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    return fromSync(e);
  }
}

/** Maps a service `Result` failure (status + message) to the typed errors. */
function fromService(r: { error: unknown; status: number }): never {
  const message = String(r.error);
  switch (r.status) {
    case 400:
      throw new ApiError("invalid_request", message);
    case 403:
      throw new ApiError("forbidden", message);
    case 404:
      throw new ApiError("not_found", message);
    case 409:
      throw new ApiError("conflict", message);
    case 429:
      throw new ApiError("rate_limited", message);
    default:
      throw new ApiError("internal_error", "Something went wrong.");
  }
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

// ── Mapping from the sync layer's shapes to the public ones ─────────────────

type SyncItem = Awaited<ReturnType<typeof ledgerSync.getTabLedger>>["items"][number];

function toLedgerItem(item: SyncItem, currency: string) {
  return item.type === "expense"
    ? { ...item, currency, deleted: false as const }
    : { ...item, currency, note: null, deleted: false as const };
}

const withReserved = <T extends object>(detail: T) => ({
  ...detail,
  deleted: false as const,
  category: null,
  notes: null,
  receipt: null,
});

const READ = API_TABS_READ_SCOPE;
const EXPENSES = API_EXPENSES_READ_SCOPE;

export const routes: RouteDef<any, any, any>[] = [
  route({
    operationId: "getMe",
    method: "get",
    path: "/me",
    summary: "The signed-in user",
    description: "Who the access token acts for. The same person is marked `isMe` in every tab.",
    tag: "Identity",
    scope: READ,
    responses: [{ status: 200, description: "The user.", schema: s.Me }, notModified, unauthorized, insufficientScope, rateLimited],
    async handle({ principal }) {
      const me = await userData.getById(principal.userId);
      if (!me) throw new ApiError("unauthorized", "The user no longer exists.");
      return {
        body: { id: me.id, name: me.name, currency: me.defaultCurrency ?? null, timezone: me.timezone ?? "UTC" },
      };
    },
  }),

  route({
    operationId: "listTabs",
    method: "get",
    path: "/tabs",
    summary: "List tabs",
    description:
      "The caller's tabs, newest first. **Group tabs only unless you pass `includeDirect=true`**, which adds 1:1 tabs with friends (`kind: direct`). Names are live display names: do not store them.",
    tag: "Tabs",
    scope: READ,
    query: s.TabsQuery,
    responses: [{ status: 200, description: "A page of tabs.", schema: s.TabList }, notModified, invalid, unauthorized, insufficientScope, rateLimited],
    async handle({ principal, query, timeZone }) {
      if (query.archived) return { body: { items: [], nextCursor: null } };
      const page = await sync(async () =>
        ledgerSync.listTabs({
          userId: principal.userId,
          includeDirect: query.includeDirect,
          limit: query.limit,
          cursor: query.cursor,
          timeZone: await timeZone(),
        }),
      );
      return { body: page };
    },
  }),

  route({
    operationId: "getTab",
    method: "get",
    path: "/tabs/{tabId}",
    summary: "Get a tab",
    description: "One tab with everyone in it and each person's balance. Someone who is not a member gets 404.",
    tag: "Tabs",
    scope: READ,
    params: s.TabParams,
    responses: [{ status: 200, description: "The tab.", schema: s.Tab }, notModified, notFound("Tab"), unauthorized, insufficientScope, rateLimited],
    async handle({ principal, params }) {
      const tab = await ledgerSync.getTab({ userId: principal.userId, tabId: params.tabId });
      if (!tab) throw new ApiError("not_found", "Tab not found.");
      return { body: tab };
    },
  }),

  route({
    operationId: "getTabLedger",
    method: "get",
    path: "/tabs/{tabId}/ledger",
    summary: "Tab ledger",
    description:
      "Expenses and settlements that involve the caller, in one stream ordered by date, then type (expenses first), then id; the order never changes, so a cursor never skips or repeats an item. `balanceAsOf.amount` plus the effect of every item from `from` onward equals `balance`. Deleted items are not listed: read tombstones from `GET /changes`.",
    tag: "Ledger",
    scope: EXPENSES,
    params: s.TabParams,
    query: s.LedgerQuery,
    responses: [{ status: 200, description: "A page of the ledger.", schema: s.Ledger }, notModified, invalid, notFound("Tab"), unauthorized, insufficientScope, rateLimited],
    async handle({ principal, params, query, timeZone }) {
      const out = await sync(async () =>
        ledgerSync.getTabLedger({
          userId: principal.userId,
          tabId: params.tabId,
          from: query.from,
          to: query.to,
          limit: query.limit,
          pageCursor: query.cursor,
          timeZone: await timeZone(),
        }),
      );
      return {
        body: {
          tab: out.tab,
          balance: out.balance,
          balanceAsOf: out.balanceAsOf ?? null,
          changesCursor: out.cursor,
          items: out.items.map((i) => toLedgerItem(i, out.tab.currency)),
          nextCursor: out.nextCursor ?? null,
        },
      };
    },
  }),

  route({
    operationId: "getExpense",
    method: "get",
    path: "/expenses/{expenseId}",
    summary: "Get an expense",
    description:
      "Everything in the ledger item plus who owes and who paid how much. Replaces the MCP tool `get_expense_breakdown`. A deleted expense, or one in a tab the caller is not in, is 404.",
    tag: "Expenses",
    scope: EXPENSES,
    params: s.ExpenseParams,
    responses: [{ status: 200, description: "The expense.", schema: s.ExpenseDetail }, notModified, notFound("Expense"), unauthorized, insufficientScope, rateLimited],
    async handle({ principal, params, timeZone }) {
      const [detail] = await ledgerSync.getExpenseDetails({
        userId: principal.userId,
        expenseIds: [params.expenseId],
        timeZone: await timeZone(),
      });
      if (!detail) throw new ApiError("not_found", "Expense not found.");
      return { body: withReserved(detail) };
    },
  }),

  route({
    operationId: "batchGetExpenses",
    method: "post",
    path: "/expenses:batchGet",
    summary: "Get several expenses",
    description:
      "Up to 50 expenses in one call, for lists that show a split per row. Ids that do not exist, or that the caller cannot see, come back in `missing`. Order follows the request. This is a read: it is safe to retry.",
    tag: "Expenses",
    scope: EXPENSES,
    body: s.BatchGetBody,
    responses: [{ status: 200, description: "The expenses found.", schema: s.ExpenseBatch }, invalid, unauthorized, insufficientScope, rateLimited],
    async handle({ principal, body, timeZone }) {
      const found = await ledgerSync.getExpenseDetails({
        userId: principal.userId,
        expenseIds: body.ids,
        timeZone: await timeZone(),
      });
      const byId = new Map(found.map((d) => [d.id, d]));
      const ids = [...new Set(body.ids)];
      return {
        body: {
          items: ids.flatMap((id) => (byId.has(id) ? [withReserved(byId.get(id)!)] : [])),
          missing: ids.filter((id) => !byId.has(id)),
        },
      };
    },
  }),

  route({
    operationId: "getSettlement",
    method: "get",
    path: "/settlements/{settlementId}",
    summary: "Get a settlement",
    tag: "Settlements",
    scope: EXPENSES,
    params: s.SettlementParams,
    responses: [{ status: 200, description: "The settlement.", schema: s.SettlementDetail }, notModified, notFound("Settlement"), unauthorized, insufficientScope, rateLimited],
    async handle({ principal, params, timeZone }) {
      const detail = await ledgerSync.getSettlementDetail({
        userId: principal.userId,
        settlementId: params.settlementId,
        timeZone: await timeZone(),
      });
      if (!detail) throw new ApiError("not_found", "Settlement not found.");
      return { body: { ...detail, deleted: false as const } };
    },
  }),

  route({
    operationId: "listChanges",
    method: "get",
    path: "/changes",
    summary: "Change feed",
    description:
      "What changed in the caller's tabs since `cursor`, one entry per entity in its latest state. Without `cursor` it returns no items and a `nextCursor` meaning \"now\". Deletions are tombstones (`op: deleted`), and so is losing access to a tab (`kind: tab`, `op: deleted`). The caller's own changes are included: de-duplicate by `id` and `version`. Expense and settlement entries need the `expenses:read` scope. A cursor older than the retained history returns `410` with `cursor_expired`.",
    tag: "Sync",
    scope: READ,
    query: s.ChangesQuery,
    responses: [
      { status: 200, description: "A page of changes.", schema: s.ChangesPage },
      notModified,
      invalid,
      unauthorized,
      insufficientScope,
      errorDoc(410, "The cursor is older than the retained history. Do a full resync."),
      rateLimited,
    ],
    async handle({ principal, query, timeZone }) {
      const page = await sync(async () =>
        ledgerSync.getChanges({
          userId: principal.userId,
          cursor: query.cursor,
          limit: query.limit,
          timeZone: await timeZone(),
        }),
      );
      const canSeeEntries = hasScope(principal.scopes, EXPENSES);
      const items = toApiChanges(page.changes)
        .filter((c) => c.kind === "tab" || canSeeEntries)
        .map(({ seq: _seq, ...change }) => change);
      return { body: { items, nextCursor: page.nextCursor, hasMore: page.hasMore } };
    },
  }),

  route({
    operationId: "putWebhookSubscription",
    method: "put",
    path: "/webhooks/subscription",
    summary: "Create or update the webhook subscription",
    description:
      "One subscription per user and app; saving again updates it and re-enables a disabled one. Before anything is stored, Tab POSTs a signed `verification` event to the URL, which must answer `2xx` with `{ \"challenge\": <the challenge> }` within 5 seconds. `secret` is returned only on creation. Deliveries carry no personal data: fetch details with the API.",
    tag: "Webhooks",
    scope: API_WEBHOOKS_SCOPE,
    body: s.WebhookPutBody,
    responses: [
      { status: 201, description: "Created. Includes the signing `secret`.", schema: s.WebhookSubscriptionSaved },
      { status: 200, description: "Updated. `secret` is null.", schema: s.WebhookSubscriptionSaved },
      invalid,
      unauthorized,
      insufficientScope,
      rateLimited,
    ],
    async handle({ principal, body }) {
      const r = await webhookService.putV1(principal.userId, principal.clientId, {
        url: body.url,
        events: body.events,
      });
      if (!r.success) fromService(r);
      const d = r.data;
      return {
        status: d.created ? 201 : 200,
        body: { id: d.id, url: d.url, events: d.events, createdAt: d.createdAt.toISOString(), secret: d.secret ?? null },
      };
    },
  }),

  route({
    operationId: "getWebhookSubscription",
    method: "get",
    path: "/webhooks/subscription",
    summary: "Get the webhook subscription",
    tag: "Webhooks",
    scope: API_WEBHOOKS_SCOPE,
    responses: [{ status: 200, description: "The subscription.", schema: s.WebhookSubscription }, notModified, notFound("Subscription"), unauthorized, insufficientScope, rateLimited],
    async handle({ principal }) {
      const r = await webhookService.getV1(principal.userId, principal.clientId);
      if (!r.success) fromService(r);
      const d = r.data;
      return {
        body: {
          id: d.id,
          url: d.url,
          events: d.events,
          status: d.status,
          createdAt: d.createdAt.toISOString(),
          lastDeliveryAt: iso(d.lastDeliveryAt),
          lastStatus: d.lastStatus,
        },
      };
    },
  }),

  route({
    operationId: "rotateWebhookSecret",
    method: "post",
    path: "/webhooks/subscription/rotate-secret",
    summary: "Rotate the signing secret",
    description: "The old secret stops working at once.",
    tag: "Webhooks",
    scope: API_WEBHOOKS_SCOPE,
    responses: [{ status: 200, description: "The new secret.", schema: s.WebhookSecret }, notFound("Subscription"), unauthorized, insufficientScope, rateLimited],
    async handle({ principal }) {
      const r = await webhookService.rotateSecret(principal.userId, principal.clientId);
      if (!r.success) fromService(r);
      return { body: { secret: r.data.secret } };
    },
  }),

  route({
    operationId: "deleteWebhookSubscription",
    method: "delete",
    path: "/webhooks/subscription",
    summary: "Delete the webhook subscription",
    tag: "Webhooks",
    scope: API_WEBHOOKS_SCOPE,
    responses: [{ status: 204, description: "Deleted." }, notFound("Subscription"), unauthorized, insufficientScope, rateLimited],
    async handle({ principal }) {
      const r = await webhookService.remove(principal.userId, principal.clientId);
      if (!r.success) fromService(r);
      return { status: 204 };
    },
  }),

  route({
    operationId: "listWebhookDeliveries",
    method: "get",
    path: "/webhooks/deliveries",
    summary: "Delivery log",
    description:
      "Recent deliveries, newest first (kept for 14 days). One delivery is one attempt sequence for a batch of events, so `eventId` is the batch's id, not the id of each event inside it.",
    tag: "Webhooks",
    scope: API_WEBHOOKS_SCOPE,
    query: s.DeliveriesQuery,
    responses: [{ status: 200, description: "A page of deliveries.", schema: s.WebhookDeliveryPage }, invalid, notFound("Subscription"), unauthorized, insufficientScope, rateLimited],
    async handle({ principal, query }) {
      const r = await webhookService.listDeliveries(principal.userId, principal.clientId, {
        limit: query.limit,
        cursor: query.cursor,
      });
      if (!r.success) {
        if (r.status === 400) throw new ApiError("invalid_cursor", "That cursor is not valid.");
        fromService(r);
      }
      return {
        body: {
          items: r.data.items.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
          nextCursor: r.data.nextCursor,
        },
      };
    },
  }),
];

