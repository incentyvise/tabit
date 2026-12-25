import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks: the OAuth layer, data, queue and services. Everything else is real. ──
const h = vi.hoisted(() => {
  class LedgerSyncError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    LedgerSyncError,
    logs: [] as Array<{ level: string; message: string; meta?: unknown }>,
    ledgerSync: {
      listTabs: vi.fn(),
      getTab: vi.fn(),
      getTabLedger: vi.fn(),
      getExpenseDetails: vi.fn(),
      getSettlementDetail: vi.fn(),
      getChanges: vi.fn(),
    },
    user: { getById: vi.fn(), getAccessStatus: vi.fn() },
    oauthApp: { hasConsent: vi.fn(), getClient: vi.fn() },
    consumeRateLimit: vi.fn(),
    webhookService: {
      put: vi.fn(),
      get: vi.fn(),
      rotateSecret: vi.fn(),
      remove: vi.fn(),
      listDeliveries: vi.fn(),
    },
  };
});

vi.mock("@better-auth/mcp", () => ({
  // Stands in for JWT verification: the "token" is base64url JSON claims.
  requireMcpAuth:
    (_auth: unknown, handler: (r: Request, claims: Record<string, unknown>) => Promise<Response>) =>
    async (req: Request) => {
      const header = req.headers.get("authorization");
      const challenge = { "WWW-Authenticate": 'Bearer resource_metadata="https://api.tab.test/.well-known/oauth-protected-resource/mcp"' };
      if (!header?.startsWith("Bearer ")) return new Response("{}", { status: 401, headers: challenge });
      const raw = header.slice(7);
      if (raw === "expired") {
        return new Response("{}", { status: 401, headers: { "WWW-Authenticate": 'Bearer error="invalid_token", error_description="expired"' } });
      }
      return handler(req, JSON.parse(Buffer.from(raw, "base64url").toString()));
    },
}));
vi.mock("auth", async () => {
  const shared = await vi.importActual<typeof import("shared")>("shared");
  return {
    auth: {},
    getApiBaseUrl: () => "https://api.tab.test",
    getMcpResource: () => "https://api.tab.test/mcp",
    getLegacyApiUrl: () => null,
    getLegacyMcpResource: () => null,
    issuerFor: (origin: string) => `${origin}/api/auth`,
    resourceMetadataUrl: (resource: string) => {
      const url = new URL(resource);
      return `${url.origin}/.well-known/oauth-protected-resource${url.pathname}`;
    },
    hasScope: shared.hasScope,
    API_TABS_READ_SCOPE: shared.API_TABS_READ_SCOPE,
    API_EXPENSES_READ_SCOPE: shared.API_EXPENSES_READ_SCOPE,
    API_WEBHOOKS_SCOPE: shared.API_WEBHOOKS_SCOPE,
    MCP_SCOPE_DESCRIPTIONS: { "tab:read": "Read", "tabs:read": "Tabs", "expenses:read": "Expenses", "webhooks:manage": "Webhooks" },
  };
});
vi.mock("data", async () => ({
  // The real mapper from the sync layer's entries to the public feed; the database parts are doubles.
  ...(await vi.importActual<typeof import("data")>("data")),
  ledgerSync: h.ledgerSync,
  LedgerSyncError: h.LedgerSyncError,
  user: h.user,
  oauthApp: h.oauthApp,
}));
vi.mock("queue", () => ({ consumeRateLimit: h.consumeRateLimit }));
vi.mock("services", () => ({ webhookService: h.webhookService }));
vi.mock("../lib/logger.js", () => ({
  log: (level: string, message: string, meta?: unknown) => h.logs.push({ level, message, meta }),
}));

import { readFileSync, writeFileSync } from "node:fs";
import { Hono } from "hono";
import { createV1App } from "./app.js";
import { buildOpenApiDocument } from "./openapi.js";
import { routes } from "./routes.js";
import { WebhookEvent } from "./schemas.js";
import { OPENAPI_BASE_URL, OPENAPI_SNAPSHOT } from "./snapshot.js";
import { ALL_SCOPES, doc, expectContract, token } from "./test-harness.js";

const app = createV1App();
const get = (path: string, headers: Record<string, string> = { authorization: token() }) =>
  app.request(`/${path.replace(/^\//, "")}`, { headers });
const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = { authorization: token() }) =>
  app.request(`/${path.replace(/^\//, "")}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

const person = (name: string, isMe = false, participantId = `p-${name}`) => ({ participantId, name, isMe });
const ME = person("You", true);
const SAM = person("Sam");

const expenseItem = {
  type: "expense" as const, id: "e1", version: "v-e1", date: "2026-11-17", description: "Dinner",
  total: "1210.00", paidBy: ME, myShare: "605.00", splitType: "equal",
};
const settlementItem = {
  type: "settlement" as const, id: "s1", version: "v-s1", date: "2026-11-18", amount: "250.00", from: SAM, to: ME,
};
const expenseDetail = {
  ...expenseItem, currency: "INR", tab: { id: "t1", name: "Goa" },
  createdAt: "2026-11-17T10:00:00.000Z", updatedAt: "2026-11-17T10:05:00.000Z", createdBy: ME,
  shares: [{ ...ME, amount: "605.00" }, { ...SAM, amount: "605.00" }],
  payers: [{ ...ME, amount: "1210.00" }],
};
const ledgerOut = {
  tab: { id: "t1", name: "Goa", kind: "group" as const, currency: "INR" },
  balance: "21002.50",
  balanceAsOf: { date: "2026-11-17", amount: "13376.00" },
  cursor: "184233",
  items: [expenseItem, settlementItem],
  nextCursor: "page2",
};

beforeEach(() => {
  vi.resetAllMocks();
  h.logs.length = 0;
  h.oauthApp.hasConsent.mockResolvedValue(true);
  h.oauthApp.getClient.mockResolvedValue({ id: "client-1", disabled: false });
  h.user.getAccessStatus.mockResolvedValue("active");
  h.user.getById.mockResolvedValue({ id: "u-me", name: "Parth", defaultCurrency: "INR", timezone: "Asia/Kolkata" });
  h.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSec: 0, remaining: 599, resetSec: 42 });
});

describe("mounted under /api/v1", () => {
  const root = new Hono();
  root.route("/api/v1", createV1App());
  const call = (method: string, path: string, body?: unknown) =>
    root.request(path, {
      method,
      headers: { authorization: token(), "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it("routes the colon endpoint and answers unknown paths with the typed envelope", async () => {
    h.ledgerSync.getExpenseDetails.mockResolvedValue([]);
    expect((await call("POST", "/api/v1/expenses:batchGet", { ids: ["a"] })).status).toBe(200);
    const res = await call("GET", "/api/v1/nope");
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
  });
});

describe("OpenAPI snapshot", () => {
  const generated = `${JSON.stringify(buildOpenApiDocument(routes, OPENAPI_BASE_URL), null, 2)}\n`;

  it("matches the file the website builds its API reference from", () => {
    // Regenerate with: pnpm --filter api openapi:generate
    if (process.env.UPDATE_OPENAPI) writeFileSync(OPENAPI_SNAPSHOT, generated);
    expect(readFileSync(OPENAPI_SNAPSHOT, "utf8")).toBe(generated);
  });

  it("documents every response and request example, and each one fits its schema", () => {
    let checked = 0;
    for (const [path, item] of Object.entries<any>(doc.paths)) {
      for (const [method, op] of Object.entries<any>(item)) {
        for (const [status, res] of Object.entries<any>(op.responses)) {
          const media = res.content?.["application/json"];
          if (!media?.schema || path === "/openapi.json") continue;
          expect(media.example, `${method} ${path} ${status} has no example`).toBeDefined();
          expectContract(op.operationId, Number(status), media.example);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(30);
  });

  it("request examples pass the request validators", () => {
    for (const def of routes.filter((r) => r.body)) {
      const example = doc.paths[def.path][def.method].requestBody.content["application/json"].example;
      expect(example, `${def.operationId} has no request example`).toBeDefined();
      expect(def.body!.safeParse(example).success).toBe(true);
    }
  });

  it("the webhook event example fits the WebhookEvent schema", () => {
    const schema = doc.webhooks.event.post.requestBody.content["application/json"];
    expect(WebhookEvent.safeParse(schema.example).success).toBe(true);
  });
});

describe("OpenAPI document", () => {
  it("is served without a token, as OpenAPI 3.1, and equals the generated document", async () => {
    const res = await get("openapi.json", {});
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    const body = await res.json();
    expect(body.openapi).toBe("3.1.0");
    expect(body).toEqual(JSON.parse(JSON.stringify(doc)));
  });

  it("documents every route once, with unique operation ids and a scope", () => {
    const ops = Object.values<any>(doc.paths).flatMap((p) => Object.values<any>(p));
    const ids = ops.map((o) => o.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of routes) {
      const op = (doc.paths as any)[r.path]?.[r.method];
      expect(op, `${r.method} ${r.path}`).toBeDefined();
      expect(op.security).toEqual(r.scope ? [{ oauth2: [r.scope] }] : []);
      expect(op.responses["401"], `${r.operationId} documents 401`).toBeDefined();
      expect(op.responses["429"], `${r.operationId} documents 429`).toBeDefined();
    }
  });

  it("only $refs schemas that exist", () => {
    const text = JSON.stringify(doc);
    const refs = [...text.matchAll(/"\$ref":"#\/components\/(\w+)\/([\w.-]+)"/g)];
    expect(refs.length).toBeGreaterThan(10);
    for (const [, kind, name] of refs) expect((doc.components as any)[kind!][name!], `${kind}/${name}`).toBeDefined();
  });

  it("describes the OAuth flow, the webhook event, and money as strings", () => {
    const flow = (doc.components as any).securitySchemes.oauth2.flows.authorizationCode;
    expect(Object.keys(flow.scopes).sort()).toEqual(["expenses:read", "tabs:read", "webhooks:manage"]);
    expect(flow.tokenUrl).toBe("https://api.tab.test/api/auth/oauth2/token");
    expect((doc as any).webhooks.event.post.requestBody.content["application/json"].schema.$ref).toBe("#/components/schemas/WebhookEvent");
    const ledger = (doc.components as any).schemas.LedgerExpense.properties;
    expect(ledger.total.type).toBe("string");
    expect(ledger.myShare.type).toBe("string");
  });
});

describe("authentication and errors", () => {
  it("answers a missing token with 401, the typed envelope, a challenge and a request id", async () => {
    const res = await get("me", {});
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("Bearer");
    const body = await res.json();
    expectContract("getMe", 401, body);
    expect(body.error.code).toBe("unauthorized");
    expect(body.error.message).toMatch(/refresh/i);
    expect(body.error.requestId).toBe(res.headers.get("x-request-id"));
  });

  it("answers an expired token with 401 and the refresh hint, keeping the OAuth challenge", async () => {
    const res = await get("me", { authorization: "Bearer expired" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("invalid_token");
    expect((await res.json()).error.code).toBe("unauthorized");
  });

  it("rejects an app the user disconnected, immediately", async () => {
    h.oauthApp.hasConsent.mockResolvedValue(false);
    const res = await get("me");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("access revoked");
    expect((await res.json()).error.message).toMatch(/disconnected/);
    expect(h.oauthApp.hasConsent).toHaveBeenCalledWith("u-me", "client-1");
  });

  it("rejects an app an admin disabled, even with a valid token and consent", async () => {
    h.oauthApp.getClient.mockResolvedValue({ id: "client-1", disabled: true });
    expect((await get("me")).status).toBe(401);
    h.oauthApp.getClient.mockResolvedValue(null);
    expect((await get("me")).status).toBe(401);
  });

  it("refuses an oversized body with 413 before reading it", async () => {
    const res = await send("POST", "expenses:batchGet", "x".repeat(70 * 1024));
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("payload_too_large");
    expect(h.ledgerSync.getExpenseDetails).not.toHaveBeenCalled();
  });

  it("refuses banned users with 403", async () => {
    h.user.getAccessStatus.mockResolvedValue("banned");
    const res = await get("me");
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("forbidden");
  });

  it("uses the caller's request id when it is sane, and makes one otherwise", async () => {
    const ok = await get("me", { authorization: token(), "x-request-id": "trace-abc_123" });
    expect(ok.headers.get("x-request-id")).toBe("trace-abc_123");
    const bad = await get("me", { authorization: token(), "x-request-id": "<script>" });
    expect(bad.headers.get("x-request-id")).toMatch(/^req_[\w-]{16}$/);
  });

  it("answers an unknown endpoint with a typed 404", async () => {
    const res = await get("nope");
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toMatchObject({ code: "not_found", requestId: expect.any(String) });
  });

  it("turns an unexpected failure into a generic 500 that leaks nothing", async () => {
    h.user.getById.mockRejectedValue(new Error("connection string postgres://secret@db"));
    const res = await get("me");
    expect(res.status).toBe(500);
    const body = await res.json();
    expectContract("getMe", 401, body); // same envelope shape
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(body.error.code).toBe("internal_error");
  });

  it("never logs bearer tokens", async () => {
    const t = token();
    await get("tabs/missing/ledger", { authorization: t });
    h.user.getById.mockRejectedValue(new Error("boom"));
    await get("me", { authorization: t });
    expect(h.logs.length).toBeGreaterThan(0);
    const dump = JSON.stringify(h.logs);
    expect(dump).not.toContain(t);
    expect(dump).not.toContain(t.slice(7));
    expect(h.logs.every((l) => (l.meta as any)?.requestId)).toBe(true);
  });
});

describe("rate limiting", () => {
  it("advertises the policy and what is left", async () => {
    const res = await get("me");
    expect(res.headers.get("ratelimit-policy")).toBe('"default";q=600;w=60');
    expect(res.headers.get("ratelimit")).toBe('"default";r=599;t=42');
    expect(h.consumeRateLimit).toHaveBeenCalledWith("api:u-me:client-1", 600, 60);
  });

  it("answers 429 with Retry-After and the envelope", async () => {
    h.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSec: 17, remaining: 0, resetSec: 17 });
    const res = await get("me");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("17");
    const body = await res.json();
    expectContract("getMe", 429, body);
    expect(body.error.code).toBe("rate_limited");
  });

  it("limits per user and app, so one app cannot starve another", async () => {
    await get("me", { authorization: token({ azp: "other-app" }) });
    expect(h.consumeRateLimit).toHaveBeenCalledWith("api:u-me:other-app", 600, 60);
  });
});

describe("scopes", () => {
  const cases: Array<[string, string, string]> = [
    ["GET", "me", "tabs:read"],
    ["GET", "tabs", "tabs:read"],
    ["GET", "tabs/t1", "tabs:read"],
    ["GET", "changes", "tabs:read"],
    ["GET", "tabs/t1/ledger", "expenses:read"],
    ["GET", "expenses/e1", "expenses:read"],
    ["POST", "expenses:batchGet", "expenses:read"],
    ["GET", "settlements/s1", "expenses:read"],
    ["GET", "webhooks/subscription", "webhooks:manage"],
    ["PUT", "webhooks/subscription", "webhooks:manage"],
    ["POST", "webhooks/subscription/rotate-secret", "webhooks:manage"],
    ["DELETE", "webhooks/subscription", "webhooks:manage"],
    ["GET", "webhooks/deliveries", "webhooks:manage"],
  ];

  it("covers every route", () => {
    expect(cases).toHaveLength(routes.length);
    for (const r of routes) {
      const hit = cases.find(([m, , s]) => m === r.method.toUpperCase() && s === r.scope);
      expect(hit, `${r.method} ${r.path}`).toBeDefined();
    }
  });

  for (const [method, path, scope] of cases) {
    it(`${method} /${path} needs ${scope} and says so with 403`, async () => {
      const others = ALL_SCOPES.split(" ").filter((s) => s !== scope).join(" ");
      const res = await send(method, path, method === "GET" || method === "DELETE" ? undefined : {}, {
        authorization: token({ scope: `openid offline_access ${others}` }),
      });
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.error.code).toBe("insufficient_scope");
      expect(body.error.details).toEqual({ requiredScopes: [scope] });
      expect(res.headers.get("www-authenticate")).toContain(`scope="${scope}"`);
      expect(res.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    });
  }

  it("rejects the MCP tab:read scope on every endpoint", async () => {
    h.ledgerSync.getTabLedger.mockResolvedValue(ledgerOut);
    h.webhookService.get.mockResolvedValue({ success: false, error: "No webhook subscription", status: 404 });
    h.ledgerSync.listTabs.mockResolvedValue({ items: [], nextCursor: null });
    const auth = { authorization: token({ scope: "tab:read" }) };
    for (const res of [
      await get("tabs", auth),
      await get("tabs/t1/ledger", auth),
      await get("webhooks/subscription", auth),
      await send("PUT", "webhooks/subscription", { url: "https://example.com/h" }, auth),
      await send("DELETE", "webhooks/subscription", undefined, auth),
      await send("POST", "webhooks/subscription/rotate-secret", undefined, auth),
    ]) {
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("insufficient_scope");
    }
  });

  it("rejects a token that carries no API scope at all", async () => {
    const res = await get("tabs", { authorization: token({ scope: "openid profile" }) });
    expect(res.status).toBe(403);
  });
});

describe("GET /me", () => {
  it("returns the user", async () => {
    const res = await get("me");
    expect(res.status).toBe(200);
    const body = await res.json();
    expectContract("getMe", 200, body);
    expect(body).toEqual({ id: "u-me", name: "Parth", currency: "INR", timezone: "Asia/Kolkata" });
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("falls back to UTC and a null currency", async () => {
    h.user.getById.mockResolvedValue({ id: "u-me", name: "P", defaultCurrency: null, timezone: null });
    const body = await (await get("me")).json();
    expect(body).toMatchObject({ currency: null, timezone: "UTC" });
    expectContract("getMe", 200, body);
  });
});

describe("GET /tabs", () => {
  const page = {
    items: [
      { id: "t1", name: "Goa", kind: "group", currency: "INR", memberCount: 3, expenseCount: 12, lastActivity: "2026-11-17T10:00:00.000Z", balance: "21002.50", archived: false },
      { id: "t2", name: "Sam", kind: "direct", currency: "INR", memberCount: 2, expenseCount: 0, lastActivity: null, balance: "-40.00", archived: false },
    ],
    nextCursor: "next",
  };

  it("lists group tabs by default and passes the paging through", async () => {
    h.ledgerSync.listTabs.mockResolvedValue(page);
    const res = await get("tabs");
    expect(res.status).toBe(200);
    expectContract("listTabs", 200, await res.json());
    expect(h.ledgerSync.listTabs).toHaveBeenCalledWith({
      userId: "u-me", includeDirect: false, limit: 50, cursor: undefined, timeZone: "Asia/Kolkata",
    });
  });

  it("includes direct tabs only when asked", async () => {
    h.ledgerSync.listTabs.mockResolvedValue(page);
    await get("tabs?includeDirect=true&limit=200&cursor=abc");
    expect(h.ledgerSync.listTabs).toHaveBeenCalledWith(expect.objectContaining({ includeDirect: true, limit: 200, cursor: "abc" }));
  });

  it.each([["true", true], ["false", false]])("passes archived=%s on as a filter", async (q, archived) => {
    h.ledgerSync.listTabs.mockResolvedValue(page);
    await get(`tabs?archived=${q}`);
    expect(h.ledgerSync.listTabs).toHaveBeenCalledWith(expect.objectContaining({ archived }));
  });

  it.each(["limit=0", "limit=201", "limit=abc", "includeDirect=yes", "archived=1"])("rejects %s as invalid_request", async (q) => {
    const res = await get(`tabs?${q}`);
    expect(res.status).toBe(400);
    const body = await res.json();
    expectContract("listTabs", 400, body);
    expect(body.error.code).toBe("invalid_request");
    expect(body.error.details.issues[0].path).toBe(q.split("=")[0]);
  });

  it("maps a bad cursor to invalid_cursor", async () => {
    h.ledgerSync.listTabs.mockRejectedValue(new h.LedgerSyncError("invalid_cursor", "x"));
    const res = await get("tabs?cursor=zzz");
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_cursor");
  });
});

describe("GET /tabs/{tabId}", () => {
  const tab = {
    id: "t1", name: "Goa", kind: "group", currency: "INR", memberCount: 2, expenseCount: 1,
    lastActivity: null, balance: "60.00", archived: false,
    members: [
      { participantId: "p1", name: "You", isMe: true, kind: "member", balance: "60.00" },
      { participantId: "p2", name: "Sam", isMe: false, kind: "member", balance: "-60.00" },
    ],
  };

  it("returns the tab with members and their balances", async () => {
    h.ledgerSync.getTab.mockResolvedValue(tab);
    const res = await get("tabs/t1");
    expect(res.status).toBe(200);
    expectContract("getTab", 200, await res.json());
  });

  it("answers 404, not 403, for a tab the user is not in", async () => {
    h.ledgerSync.getTab.mockResolvedValue(null);
    const res = await get("tabs/foreign");
    expect(res.status).toBe(404);
    const body = await res.json();
    expectContract("getTab", 404, body);
    expect(body.error.code).toBe("not_found");
  });
});

describe("GET /tabs/{tabId}/ledger", () => {
  it("returns the ledger in the documented shape, with currency, deleted:false and the changes cursor", async () => {
    h.ledgerSync.getTabLedger.mockResolvedValue(ledgerOut);
    const res = await get("tabs/t1/ledger?from=2026-11-17&to=2026-12-31&limit=2&cursor=abc");
    expect(res.status).toBe(200);
    const body = await res.json();
    expectContract("getTabLedger", 200, body);
    expect(h.ledgerSync.getTabLedger).toHaveBeenCalledWith({
      userId: "u-me", tabId: "t1", from: "2026-11-17", to: "2026-12-31", limit: 2, pageCursor: "abc", timeZone: "Asia/Kolkata",
    });
    expect(body).toMatchObject({
      balance: "21002.50",
      balanceAsOf: { date: "2026-11-17", amount: "13376.00" },
      changesCursor: "184233",
      nextCursor: "page2",
    });
    expect(body.items[0]).toMatchObject({ type: "expense", currency: "INR", deleted: false, total: "1210.00", myShare: "605.00" });
    expect(body.items[1]).toMatchObject({ type: "settlement", currency: "INR", deleted: false, note: null });
  });

  it("has a null balanceAsOf without `from`, and a null nextCursor on the last page", async () => {
    h.ledgerSync.getTabLedger.mockResolvedValue({ ...ledgerOut, balanceAsOf: undefined, nextCursor: undefined });
    const body = await (await get("tabs/t1/ledger")).json();
    expectContract("getTabLedger", 200, body);
    expect(body.balanceAsOf).toBeNull();
    expect(body.nextCursor).toBeNull();
  });

  it("never reports a tombstone", async () => {
    h.ledgerSync.getTabLedger.mockResolvedValue(ledgerOut);
    const body = await (await get("tabs/t1/ledger")).json();
    expect(body.items.every((i: any) => i.deleted === false)).toBe(true);
  });

  it.each([
    ["from=2026-13-40", "from"],
    ["from=17-11-2026", "from"],
    ["to=yesterday", "to"],
    ["from=2026-12-02&to=2026-12-01", "from"],
    ["limit=500", "limit"],
  ])("rejects %s", async (q, field) => {
    const res = await get(`tabs/t1/ledger?${q}`);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.details.issues[0].path).toBe(field);
  });

  it("answers 404 for foreign and unknown tabs alike", async () => {
    h.ledgerSync.getTabLedger.mockRejectedValueOnce(new h.LedgerSyncError("not_found", "Tab not found."));
    h.ledgerSync.getTabLedger.mockRejectedValueOnce(new h.LedgerSyncError("forbidden", "nope"));
    const a = await get("tabs/unknown/ledger");
    const b = await get("tabs/foreign/ledger");
    expect([a.status, b.status]).toEqual([404, 404]);
    const [ba, bb] = [await a.json(), await b.json()];
    expect(ba.error.message).toBe(bb.error.message);
    expect(ba.error.code).toBe("not_found");
  });

  it("maps a bad page cursor to invalid_cursor", async () => {
    h.ledgerSync.getTabLedger.mockRejectedValue(new h.LedgerSyncError("invalid_cursor", "bad"));
    const res = await get("tabs/t1/ledger?cursor=zzz");
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_cursor");
  });
});

describe("expenses", () => {
  it("GET /expenses/{id} returns the detail, with reserved fields explicitly null", async () => {
    h.ledgerSync.getExpenseDetails.mockResolvedValue([expenseDetail]);
    const res = await get("expenses/e1");
    expect(res.status).toBe(200);
    const body = await res.json();
    expectContract("getExpense", 200, body);
    expect(body).toMatchObject({ category: null, notes: null, receipt: null, deleted: false });
    expect(body.shares.reduce((s: number, x: any) => s + Number(x.amount), 0)).toBeCloseTo(Number(body.total), 2);
    expect(body.payers.reduce((s: number, x: any) => s + Number(x.amount), 0)).toBeCloseTo(Number(body.total), 2);
    expect(h.ledgerSync.getExpenseDetails).toHaveBeenCalledWith({ userId: "u-me", expenseIds: ["e1"], timeZone: "Asia/Kolkata" });
  });

  it("answers 404 for a deleted, foreign or unrelated expense", async () => {
    h.ledgerSync.getExpenseDetails.mockResolvedValue([]);
    const res = await get("expenses/gone");
    expect(res.status).toBe(404);
    expectContract("getExpense", 404, await res.json());
  });

  describe("POST /expenses:batchGet", () => {
    it("returns what it found in request order, and lists the rest as missing", async () => {
      h.ledgerSync.getExpenseDetails.mockResolvedValue([
        { ...expenseDetail, id: "b" }, { ...expenseDetail, id: "a" },
      ]);
      const res = await send("POST", "expenses:batchGet", { ids: ["a", "x", "b", "a"] });
      expect(res.status).toBe(200);
      const body = await res.json();
      expectContract("batchGetExpenses", 200, body);
      expect(body.items.map((i: any) => i.id)).toEqual(["a", "b"]);
      expect(body.missing).toEqual(["x"]);
      expect(h.ledgerSync.getExpenseDetails).toHaveBeenCalledWith(
        expect.objectContaining({ expenseIds: ["a", "x", "b", "a"] }),
      );
    });

    it("accepts exactly 50 ids and refuses 51, none, or junk", async () => {
      h.ledgerSync.getExpenseDetails.mockResolvedValue([]);
      const ids = (n: number) => Array.from({ length: n }, (_, i) => `e${i}`);
      expect((await send("POST", "expenses:batchGet", { ids: ids(50) })).status).toBe(200);
      for (const body of [{ ids: ids(51) }, { ids: [] }, { ids: [1] }, {}, { ids: ["a"], extra: 1 }, "not json", "[]"]) {
        const res = await send("POST", "expenses:batchGet", body);
        expect(res.status, JSON.stringify(body)).toBe(400);
        const out = await res.json();
        expectContract("batchGetExpenses", 400, out);
        expect(out.error.code).toBe("invalid_request");
      }
    });

    it("is not cacheable by ETag (it is a POST)", async () => {
      h.ledgerSync.getExpenseDetails.mockResolvedValue([]);
      const res = await send("POST", "expenses:batchGet", { ids: ["a"] });
      expect(res.headers.get("etag")).toBeNull();
    });
  });
});

describe("GET /settlements/{id}", () => {
  const settlement = {
    ...settlementItem, currency: "INR", tab: { id: "t1", name: "Goa" }, note: null,
    createdAt: "2026-11-18T10:00:00.000Z", updatedAt: "2026-11-18T10:00:00.000Z",
  };
  it("returns the settlement", async () => {
    h.ledgerSync.getSettlementDetail.mockResolvedValue(settlement);
    const res = await get("settlements/s1");
    expect(res.status).toBe(200);
    expectContract("getSettlement", 200, await res.json());
  });
  it("answers 404 when it is not theirs", async () => {
    h.ledgerSync.getSettlementDetail.mockResolvedValue(null);
    const res = await get("settlements/s9");
    expect(res.status).toBe(404);
    expectContract("getSettlement", 404, await res.json());
  });
});

describe("GET /changes", () => {
  const entry = (over: Record<string, unknown>) => ({
    seq: "1", tabId: "t1", entityType: "expense", entityId: "e1", state: "present", op: "created",
    occurredAt: "2026-12-01T10:00:00.000Z", item: expenseItem, ...over,
  });

  it("baselines without a cursor: no items and a cursor meaning now", async () => {
    h.ledgerSync.getChanges.mockResolvedValue({ changes: [], balances: {}, nextCursor: "500", hasMore: false });
    const res = await get("changes");
    const body = await res.json();
    expectContract("listChanges", 200, body);
    expect(body).toEqual({ items: [], nextCursor: "500", hasMore: false });
    expect(h.ledgerSync.getChanges).toHaveBeenCalledWith({ userId: "u-me", cursor: undefined, limit: 50, timeZone: "Asia/Kolkata" });
  });

  it("returns created, updated and deleted entries with versions, tombstones included", async () => {
    h.ledgerSync.getChanges.mockResolvedValue({
      changes: [
        entry({ seq: "1", op: "created" }),
        entry({ seq: "2", entityType: "settlement", entityId: "s1", op: "updated", item: settlementItem }),
        entry({ seq: "3", entityId: "e2", state: "deleted", op: "deleted", item: undefined }),
        entry({ seq: "4", entityId: "e3", state: "not_involved", op: "deleted", item: undefined }),
        entry({ seq: "5", entityType: "membership", entityId: "u-me", tabId: "t9", state: "left", op: "deleted", item: undefined }),
      ],
      balances: {}, nextCursor: "5", hasMore: true,
    });
    const res = await get("changes?cursor=0&limit=5");
    const body = await res.json();
    expectContract("listChanges", 200, body);
    expect(body.items).toEqual([
      { kind: "expense", op: "created", id: "e1", tabId: "t1", version: "v-e1", occurredAt: "2026-12-01T10:00:00.000Z" },
      { kind: "settlement", op: "updated", id: "s1", tabId: "t1", version: "v-s1", occurredAt: "2026-12-01T10:00:00.000Z" },
      { kind: "expense", op: "deleted", id: "e2", tabId: "t1", version: null, occurredAt: "2026-12-01T10:00:00.000Z" },
      { kind: "expense", op: "deleted", id: "e3", tabId: "t1", version: null, occurredAt: "2026-12-01T10:00:00.000Z" },
      { kind: "tab", op: "deleted", id: "t9", tabId: "t9", version: null, occurredAt: "2026-12-01T10:00:00.000Z" },
    ]);
    expect(body).toMatchObject({ nextCursor: "5", hasMore: true });
    expect(JSON.stringify(body)).not.toContain('"seq"');
  });

  it("answers 410 cursor_expired so the client knows to resync", async () => {
    h.ledgerSync.getChanges.mockRejectedValue(new h.LedgerSyncError("cursor_expired", "old"));
    const res = await get("changes?cursor=1");
    expect(res.status).toBe(410);
    const body = await res.json();
    expectContract("listChanges", 410, body);
    expect(body.error.code).toBe("cursor_expired");
    expect(body.error.message).toMatch(/resync/i);
  });

  it("answers 400 invalid_cursor for a garbage cursor", async () => {
    h.ledgerSync.getChanges.mockRejectedValue(new h.LedgerSyncError("invalid_cursor", "bad"));
    const res = await get("changes?cursor=abc");
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_cursor");
  });

  it("hides expense and settlement entries from a token without expenses:read", async () => {
    h.ledgerSync.getChanges.mockResolvedValue({
      changes: [entry({}), entry({ seq: "2", entityType: "tab", entityId: "t1", op: "updated", item: { currency: "INR", kind: "group" } })],
      balances: {}, nextCursor: "2", hasMore: false,
    });
    const body = await (await get("changes?cursor=0", { authorization: token({ scope: "tabs:read" }) })).json();
    expect(body.items.map((i: any) => i.kind)).toEqual(["tab"]);
  });
});

describe("conditional GET", () => {
  it("returns an ETag and answers If-None-Match with an empty 304", async () => {
    h.ledgerSync.getTab.mockResolvedValue({
      id: "t1", name: "Goa", kind: "group", currency: "INR", memberCount: 1, expenseCount: 0,
      lastActivity: null, balance: "0.00", archived: false, members: [],
    });
    const first = await get("tabs/t1");
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^W\/"[\w-]{22}"$/);
    expect(first.headers.get("vary")).toBe("Authorization");

    const again = await get("tabs/t1", { authorization: token(), "if-none-match": etag });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe("");
    expect(again.headers.get("etag")).toBe(etag);

    const list = await get("tabs/t1", { authorization: token(), "if-none-match": `"other", ${etag}` });
    expect(list.status).toBe(304);
    expect((await get("tabs/t1", { authorization: token(), "if-none-match": "*" })).status).toBe(304);
  });

  it("changes the ETag when the data changes", async () => {
    const tab = { id: "t1", name: "Goa", kind: "group", currency: "INR", memberCount: 1, expenseCount: 0, lastActivity: null, balance: "0.00", archived: false, members: [] };
    h.ledgerSync.getTab.mockResolvedValueOnce(tab).mockResolvedValueOnce({ ...tab, balance: "5.00" });
    const a = (await get("tabs/t1")).headers.get("etag");
    const b = await get("tabs/t1", { authorization: token(), "if-none-match": a! });
    expect(b.status).toBe(200);
    expect(b.headers.get("etag")).not.toBe(a);
  });

  it("does not send ETags on errors", async () => {
    h.ledgerSync.getTab.mockResolvedValue(null);
    expect((await get("tabs/x")).headers.get("etag")).toBeNull();
  });
});

describe("webhooks", () => {
  const created = new Date("2026-12-01T10:00:00Z");

  it("PUT creates (201) with the secret, once", async () => {
    h.webhookService.put.mockResolvedValue({
      success: true, data: { id: "w1", url: "https://munzer.test/hook", events: ["expense.created"], createdAt: created, created: true, secret: "whsec_x" },
    });
    const res = await send("PUT", "webhooks/subscription", { url: "https://munzer.test/hook", events: ["expense.created"] });
    expect(res.status).toBe(201);
    const body = await res.json();
    expectContract("putWebhookSubscription", 201, body);
    expect(body.secret).toBe("whsec_x");
    expect(h.webhookService.put).toHaveBeenCalledWith("u-me", "client-1", { url: "https://munzer.test/hook", events: ["expense.created"] });
  });

  it("PUT updates (200) with a null secret", async () => {
    h.webhookService.put.mockResolvedValue({
      success: true, data: { id: "w1", url: "https://munzer.test/hook", events: ["tab.deleted"], createdAt: created, created: false },
    });
    const res = await send("PUT", "webhooks/subscription", { url: "https://munzer.test/hook" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expectContract("putWebhookSubscription", 200, body);
    expect(body.secret).toBeNull();
  });

  it.each<[unknown, string]>([
    [{}, "missing url"],
    [{ url: "https://x.test", events: ["expense.exploded"] }, "unknown event"],
    [{ url: "https://x.test", events: [] }, "empty events"],
    [{ url: "https://x.test", secret: "mine" }, "unknown key"],
  ])("PUT rejects %j (%s)", async (body) => {
    const res = await send("PUT", "webhooks/subscription", body);
    expect(res.status).toBe(400);
    expectContract("putWebhookSubscription", 400, await res.json());
    expect(h.webhookService.put).not.toHaveBeenCalled();
  });

  it("PUT passes the service's refusal (an unverifiable URL) on as invalid_request", async () => {
    h.webhookService.put.mockResolvedValue({ success: false, error: "The URL did not confirm ownership.", status: 400 });
    const res = await send("PUT", "webhooks/subscription", { url: "https://evil.test" });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatchObject({ code: "invalid_request", message: "The URL did not confirm ownership." });
  });

  it("GET returns the subscription, 404 when there is none", async () => {
    h.webhookService.get.mockResolvedValueOnce({
      success: true,
      data: { id: "w1", url: "https://munzer.test/hook", events: ["expense.created"], status: "active", createdAt: created, lastDeliveryAt: created, lastStatus: "succeeded" },
    });
    const ok = await get("webhooks/subscription");
    expect(ok.status).toBe(200);
    const okBody = await ok.json();
    expectContract("getWebhookSubscription", 200, okBody);
    expect(JSON.stringify(okBody)).not.toMatch(/secret/);

    h.webhookService.get.mockResolvedValueOnce({ success: false, error: "No webhook subscription", status: 404 });
    const none = await get("webhooks/subscription");
    expect(none.status).toBe(404);
    expectContract("getWebhookSubscription", 404, await none.json());
  });

  it("rotate-secret returns just the secret", async () => {
    h.webhookService.rotateSecret.mockResolvedValue({ success: true, data: { id: "w1", secret: "whsec_new" } });
    const res = await send("POST", "webhooks/subscription/rotate-secret");
    expect(res.status).toBe(200);
    const body = await res.json();
    expectContract("rotateWebhookSecret", 200, body);
    expect(body).toEqual({ secret: "whsec_new" });
  });

  it("DELETE answers 204 with no body, 404 when there is nothing", async () => {
    h.webhookService.remove.mockResolvedValueOnce({ success: true, data: undefined });
    const res = await send("DELETE", "webhooks/subscription");
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    h.webhookService.remove.mockResolvedValueOnce({ success: false, error: "No webhook subscription", status: 404 });
    expect((await send("DELETE", "webhooks/subscription")).status).toBe(404);
  });

  it("the delivery log pages, and maps a bad cursor to invalid_cursor", async () => {
    h.webhookService.listDeliveries.mockResolvedValueOnce({
      success: true,
      data: {
        items: [{ id: "d1", eventId: "evt_1", tabId: "t1", status: "succeeded", attempts: 1, lastStatusCode: 200, lastError: null, createdAt: created }],
        nextCursor: "more",
      },
    });
    const res = await get("webhooks/deliveries?limit=10");
    expect(res.status).toBe(200);
    expectContract("listWebhookDeliveries", 200, await res.json());
    expect(h.webhookService.listDeliveries).toHaveBeenCalledWith("u-me", "client-1", { limit: 10, cursor: undefined });

    h.webhookService.listDeliveries.mockResolvedValueOnce({ success: false, error: "invalid cursor", status: 400 });
    const bad = await get("webhooks/deliveries?cursor=zzz");
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("invalid_cursor");
  });

  it("has no id in any webhook path: a token can only ever reach its own subscription", () => {
    for (const r of routes.filter((r) => r.path.startsWith("/webhooks"))) expect(r.path).not.toMatch(/\{/);
  });
});

describe("CORS", () => {
  it("answers preflights openly, without credentials", async () => {
    const res = await app.request("/tabs", { method: "OPTIONS", headers: { origin: "https://app.munzer.test", "access-control-request-method": "GET", "access-control-request-headers": "authorization" } });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    expect(res.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("authorization");
  });
});
