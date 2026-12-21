/**
 * Worked examples for the OpenAPI document. They are hand-written so the
 * documentation shows believable data, and the contract tests validate every
 * one against its schema, so an example cannot drift from the contract.
 *
 * One story throughout: Asha ("You") and Ravi share a Goa trip.
 */

const ME = { participantId: "pt_asha", name: "You", isMe: true };
const RAVI = { participantId: "pt_ravi", name: "Ravi", isMe: false };
const MEERA = { participantId: "pt_meera", name: "Meera", isMe: false };

const dinner = {
  type: "expense",
  id: "exp_9Qk2mT7xVd",
  version: "4c1e9a07b2d3f580",
  date: "2026-12-14",
  description: "Dinner at Fisherman's Wharf",
  total: "4200.00",
  currency: "INR",
  paidBy: ME,
  myShare: "1400.00",
  splitType: "equal",
  deleted: false,
};

const payback = {
  type: "settlement",
  id: "set_3Zp8wLn1Ra",
  version: "a91f03c6d7e4b258",
  date: "2026-12-15",
  amount: "1400.00",
  currency: "INR",
  from: RAVI,
  to: ME,
  note: "UPI",
  deleted: false,
};

const tabSummary = {
  id: "tab_5Hj7cB2nQe",
  name: "Goa trip",
  kind: "group",
  currency: "INR",
  memberCount: 3,
  expenseCount: 18,
  lastActivity: "2026-12-15T18:42:10.000Z",
  balance: "2800.00",
  archived: false,
};

const expenseDetail = {
  ...dinner,
  tab: { id: "tab_5Hj7cB2nQe", name: "Goa trip" },
  createdAt: "2026-12-14T20:31:05.000Z",
  updatedAt: "2026-12-14T20:31:05.000Z",
  createdBy: ME,
  category: null,
  notes: null,
  receipt: null,
  shares: [
    { ...ME, amount: "1400.00" },
    { ...RAVI, amount: "1400.00" },
    { ...MEERA, amount: "1400.00" },
  ],
  payers: [{ ...ME, amount: "4200.00" }],
};

const settlementDetail = {
  ...payback,
  tab: { id: "tab_5Hj7cB2nQe", name: "Goa trip" },
  createdAt: "2026-12-15T18:42:10.000Z",
  updatedAt: "2026-12-15T18:42:10.000Z",
};

const subscription = {
  id: "whs_2Dv6yKf9Pt",
  url: "https://example.com/hooks/tab",
  events: ["expense.created", "expense.updated", "expense.deleted"],
  createdAt: "2026-12-01T09:00:00.000Z",
};

/** Examples for the body of each documented response, by operation and status. */
export const RESPONSE_EXAMPLES: Record<string, Record<number, unknown>> = {
  getMe: {
    200: { id: "usr_Lm4xR8vNc2", name: "Asha Mehta", currency: "INR", timezone: "Asia/Kolkata" },
  },
  listTabs: {
    200: {
      items: [
        tabSummary,
        { ...tabSummary, id: "tab_1Bw9eTz4Ls", name: "Flat 4B", memberCount: 4, expenseCount: 212, balance: "-640.50", lastActivity: "2026-12-19T07:12:44.000Z" },
      ],
      nextCursor: null,
    },
  },
  getTab: {
    200: {
      ...tabSummary,
      members: [
        { ...ME, kind: "member", balance: "2800.00" },
        { ...RAVI, kind: "member", balance: "-1400.00" },
        { ...MEERA, kind: "placeholder", balance: "-1400.00" },
      ],
    },
  },
  getTabLedger: {
    200: {
      tab: { id: "tab_5Hj7cB2nQe", name: "Goa trip", kind: "group", currency: "INR" },
      balance: "2800.00",
      balanceAsOf: { date: "2026-12-14", amount: "0.00" },
      changesCursor: "184233",
      items: [payback, dinner],
      nextCursor: "p_eyJvIjoyfQ",
    },
  },
  getExpense: { 200: expenseDetail },
  batchGetExpenses: { 200: { items: [expenseDetail], missing: ["exp_gone000000"] } },
  getSettlement: { 200: settlementDetail },
  listChanges: {
    200: {
      items: [
        { kind: "expense", op: "created", id: "exp_9Qk2mT7xVd", tabId: "tab_5Hj7cB2nQe", version: "4c1e9a07b2d3f580", occurredAt: "2026-12-14T20:31:05.000Z" },
        { kind: "settlement", op: "created", id: "set_3Zp8wLn1Ra", tabId: "tab_5Hj7cB2nQe", version: "a91f03c6d7e4b258", occurredAt: "2026-12-15T18:42:10.000Z" },
        { kind: "expense", op: "deleted", id: "exp_7Rt1uYb5Hc", tabId: "tab_5Hj7cB2nQe", version: null, occurredAt: "2026-12-16T08:03:51.000Z" },
      ],
      nextCursor: "184251",
      hasMore: false,
    },
  },
  putWebhookSubscription: {
    200: { ...subscription, secret: null },
    201: { ...subscription, secret: "whsec_4b1f0c9d2a7e83165fd0b6c2a9e47d31" },
  },
  getWebhookSubscription: {
    200: {
      id: "whs_2Dv6yKf9Pt",
      url: "https://example.com/hooks/tab",
      events: ["expense.created", "expense.updated", "expense.deleted"],
      status: "active",
      createdAt: "2026-12-01T09:00:00.000Z",
      lastDeliveryAt: "2026-12-15T18:42:11.000Z",
      lastStatus: "succeeded",
    },
  },
  rotateWebhookSecret: { 200: { secret: "whsec_9e03a7d5c1b84f26a0d7e35b8c1f4a62" } },
  listWebhookDeliveries: {
    200: {
      items: [
        { id: "dlv_8Fq3sXe6Wm", eventId: "evt_3f9a1c0b7d2e4a6f8b1c5d9e", tabId: "tab_5Hj7cB2nQe", status: "succeeded", attempts: 1, lastStatusCode: 200, lastError: null, createdAt: "2026-12-15T18:42:11.000Z" },
        { id: "dlv_1Ka5vNj2Gd", eventId: "evt_a07be14c92d85f3016e8b2c7", tabId: "tab_5Hj7cB2nQe", status: "retrying", attempts: 3, lastStatusCode: 503, lastError: "HTTP 503", createdAt: "2026-12-14T20:31:06.000Z" },
      ],
      nextCursor: null,
    },
  },
};

/** Examples for request bodies, by operation. */
export const REQUEST_EXAMPLES: Record<string, unknown> = {
  batchGetExpenses: { ids: ["exp_9Qk2mT7xVd", "exp_gone000000"] },
  putWebhookSubscription: { url: "https://example.com/hooks/tab", events: ["expense.created", "expense.updated", "expense.deleted"] },
};

const err = (code: string, message: string, details?: Record<string, unknown>) => ({
  error: { code, message, requestId: "req_Kq7mX2vTn9Lb4Hs1", ...(details ? { details } : {}) },
});

/** Error bodies by status, shared by every operation that documents that status. */
export const ERROR_EXAMPLES: Record<number, unknown> = {
  400: err("invalid_request", "Invalid request.", { issues: [{ path: "limit", message: "Too big: expected number to be <=200" }] }),
  401: err("unauthorized", "Missing or invalid access token."),
  403: err("insufficient_scope", "This token cannot do that.", { requiredScopes: ["expenses:read"] }),
  404: err("not_found", "Not found."),
  410: err("cursor_expired", "That cursor is older than the change feed keeps. Read the ledgers again."),
  429: err("rate_limited", "Too many requests. Retry after 12 seconds."),
};

/** The event Tab POSTs to a webhook URL. */
export const WEBHOOK_EVENT_EXAMPLE = {
  id: "evt_3f9a1c0b7d2e4a6f8b1c5d9e",
  type: "expense.updated",
  createdAt: "2026-12-15T18:42:11.000Z",
  data: { tabId: "tab_5Hj7cB2nQe", entityId: "exp_9Qk2mT7xVd", version: "4c1e9a07b2d3f580" },
};
