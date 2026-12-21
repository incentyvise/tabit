import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("data", () => ({
  webhook: {
    get: vi.fn(),
    getById: vi.fn(),
    upsert: vi.fn(),
    listActiveForUsers: vi.fn(),
    tabAudience: vi.fn(),
    markSuccess: vi.fn(),
    markFailure: vi.fn(),
    disable: vi.fn(),
    deleteById: vi.fn(),
    createDelivery: vi.fn(),
    updateDelivery: vi.fn(),
    deleteDelivery: vi.fn(),
    latestDelivery: vi.fn(),
    listDeliveries: vi.fn(),
  },
  ledgerSync: { getChanges: vi.fn() },
  LedgerSyncError: class LedgerSyncError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  // Same mapping as packages/data/src/api-changes.ts, for expense/settlement rows.
  toApiChanges: (entries: Array<Record<string, any>>) =>
    entries.map((e) => ({
      kind: e.entityType,
      op: e.op,
      id: e.entityId,
      tabId: e.tabId,
      version: e.op === "deleted" ? null : (e.item?.version ?? null),
      occurredAt: e.occurredAt,
      seq: e.seq,
    })),
  oauthApp: { getClient: vi.fn(), hasConsent: vi.fn() },
  user: { getAccessStatus: vi.fn() },
  onChangesCommitted: vi.fn(),
  getSafeHeadSeq: vi.fn(),
  getFannedOutSeq: vi.fn(),
  setFannedOutSeq: vi.fn(),
  pruneChangeLog: vi.fn(),
  webhookStatus: (s: { disabledAt: Date | null; failureCount: number; failingSince: Date | null }) =>
    s.disabledAt ? "disabled" : s.failingSince || s.failureCount > 0 ? "failing" : "active",
}));
vi.mock("queue", () => ({
  cancelWebhookDeliveries: vi.fn().mockResolvedValue(0),
  enqueueWebhookDelivery: vi.fn().mockResolvedValue(true),
  enqueueWebhookFanout: vi.fn(),
  getLastNotifiedSeq: vi.fn().mockResolvedValue(null),
  initLastNotifiedSeq: vi.fn(),
  filterUnannouncedSeqs: vi.fn(async (s: number[]) => s),
  markSeqsAnnounced: vi.fn(),
  setLastNotifiedSeq: vi.fn(),
  WEBHOOK_MAX_ATTEMPTS: 8,
}));

const { webhook, ledgerSync, oauthApp, user } = await import("data");
const queue = await import("queue");
const { webhookService, WEBHOOK_EVENT_TYPES, v1EventId } = await import("./webhook.js");
const { encryptWebhookSecret } = await import("./webhook-crypto.js");
const { signWebhook, verifyWebhookSignature } = await import("./webhook-sign.js");

const client = { clientId: "c1", disabled: false, redirectUris: ["https://munzer.app/cb"], uri: null };
const sub = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  clientId: "c1",
  userId: "u1",
  url: "https://api.munzer.app/hook",
  secret: encryptWebhookSecret("whsec_x"),
  createdAt: new Date("2026-12-01T00:00:00Z"),
  lastSuccessAt: null,
  lastFailureAt: null,
  failureCount: 0,
  failingSince: null,
  disabledAt: null,
  disabledReason: null,
  format: "v1",
  events: null,
  ...over,
});
const job = { subscriptionId: "s1", tabId: "t1", eventId: "evt_job", deliveryId: "d1", seq: 10, occurredAt: "2026-12-21T09:15:00Z" };
const ok = { kind: "ok" as const, statusCode: 200, durationMs: 5 };
const entry = (over: Record<string, unknown>) => ({
  seq: "11",
  tabId: "t1",
  entityType: "expense",
  entityId: "e1",
  state: "present",
  op: "created",
  occurredAt: "2026-12-21T09:15:01.000Z",
  item: { version: "v-abc", description: "Dinner", total: "90.00" },
  ...over,
});
const changes = (list: unknown[], extra = {}) => ({ changes: list, balances: {}, nextCursor: "20", hasMore: false, ...extra });
const echo = vi.fn(async (i: { body: string }) => ({ ...ok, body: JSON.stringify({ challenge: JSON.parse(i.body).challenge }) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(oauthApp.getClient).mockResolvedValue(client as never);
  vi.mocked(oauthApp.hasConsent).mockResolvedValue(true);
  vi.mocked(user.getAccessStatus).mockResolvedValue("ok");
  vi.mocked(webhook.getById).mockResolvedValue(sub() as never);
  vi.mocked(webhook.tabAudience).mockResolvedValue({ current: ["u1"], removed: new Map() });
  vi.mocked(webhook.markFailure).mockResolvedValue({ failureCount: 0, failingSince: new Date() });
  vi.mocked(queue.getLastNotifiedSeq).mockResolvedValue(null);
});

describe("v1 deliver", () => {
  test("sends one event per change with ids only, from the recorded lower bound", async () => {
    vi.mocked(queue.getLastNotifiedSeq).mockResolvedValue(9);
    vi.mocked(ledgerSync.getChanges).mockResolvedValue(
      changes([
        entry({}),
        entry({ seq: "12", entityType: "settlement", entityId: "st1", op: "updated", item: { version: "v-set" } }),
        entry({ seq: "13", entityId: "e2", op: "deleted", state: "deleted", item: undefined }),
      ]) as never,
    );
    const send = vi.fn().mockResolvedValue(ok);
    const r = await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(r.status).toBe("succeeded");
    expect(ledgerSync.getChanges).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", cursor: "9", tabIds: ["t1"] }),
    );
    const bodies = send.mock.calls.map((c) => JSON.parse(c[0].body));
    expect(bodies).toEqual([
      {
        id: v1EventId("s1", "expense", "e1", "11"),
        type: "expense.created",
        createdAt: "2026-12-21T09:15:01.000Z",
        data: { tabId: "t1", entityId: "e1", version: "v-abc" },
      },
      {
        id: v1EventId("s1", "settlement", "st1", "12"),
        type: "settlement.updated",
        createdAt: "2026-12-21T09:15:01.000Z",
        data: { tabId: "t1", entityId: "st1", version: "v-set" },
      },
      {
        id: v1EventId("s1", "expense", "e2", "13"),
        type: "expense.deleted",
        createdAt: "2026-12-21T09:15:01.000Z",
        data: { tabId: "t1", entityId: "e2", version: null },
      },
    ]);
    // no personal data
    expect(send.mock.calls.map((c) => c[0].body).join("")).not.toMatch(/Dinner|90\.00/);
    expect(send.mock.calls[0]![0].eventId).toBe(bodies[0].id);
    expect(send.mock.calls[0]![0].deliveryId).toBe("d1");
    expect(webhook.markSuccess).toHaveBeenCalledWith("s1");
    expect(queue.setLastNotifiedSeq).toHaveBeenCalledWith("s1", "t1", 20);
  });

  test("falls back to seq - 1 when no lower bound is stored, and follows pages", async () => {
    vi.mocked(ledgerSync.getChanges)
      .mockResolvedValueOnce(changes([entry({})], { nextCursor: "15", hasMore: true }) as never)
      .mockResolvedValueOnce(changes([entry({ seq: "16", entityId: "e3" })], { nextCursor: "20" }) as never);
    const send = vi.fn().mockResolvedValue(ok);
    await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(vi.mocked(ledgerSync.getChanges).mock.calls.map((c) => c[0].cursor)).toEqual(["9", "15"]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  test("event ids are deterministic across retries and unique per change", () => {
    expect(v1EventId("s1", "expense", "e1", "11")).toBe(v1EventId("s1", "expense", "e1", "11"));
    expect(v1EventId("s1", "expense", "e1", "11")).not.toBe(v1EventId("s1", "expense", "e1", "12"));
    expect(v1EventId("s1", "expense", "e1", "11")).toMatch(/^evt_[0-9a-f]{24}$/);
  });

  test("honours the events filter, and sends nothing (still a success) when nothing matches", async () => {
    vi.mocked(webhook.getById).mockResolvedValue(sub({ events: ["settlement.created"] }) as never);
    vi.mocked(ledgerSync.getChanges).mockResolvedValue(changes([entry({})]) as never);
    const send = vi.fn().mockResolvedValue(ok);
    const r = await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(r.status).toBe("succeeded");
    expect(send).not.toHaveBeenCalled();
    expect(webhook.markSuccess).toHaveBeenCalledWith("s1");
    expect(queue.setLastNotifiedSeq).toHaveBeenCalledWith("s1", "t1", 20);
  });

  test("a failed event throws for retry and does not advance the watermark", async () => {
    vi.mocked(ledgerSync.getChanges).mockResolvedValue(changes([entry({}), entry({ seq: "12", entityId: "e2" })]) as never);
    const send = vi
      .fn()
      .mockResolvedValueOnce(ok)
      .mockResolvedValueOnce({ kind: "retry", statusCode: 500, error: "HTTP 500", durationMs: 1 });
    await expect(webhookService.deliver(job, { attemptsMade: 1 }, { send })).rejects.toThrow("HTTP 500");
    expect(queue.setLastNotifiedSeq).not.toHaveBeenCalled();
    expect(webhook.markSuccess).not.toHaveBeenCalled();
    expect(webhook.markFailure).toHaveBeenCalledWith("s1", { final: false });
    expect(webhook.updateDelivery).toHaveBeenCalledWith("d1", expect.objectContaining({ status: "retrying", attempts: 2 }));
  });

  test("410 removes the subscription", async () => {
    vi.mocked(ledgerSync.getChanges).mockResolvedValue(changes([entry({})]) as never);
    const send = vi.fn().mockResolvedValue({ kind: "gone", statusCode: 410, durationMs: 1 });
    expect((await webhookService.deliver(job, { attemptsMade: 0 }, { send })).status).toBe("gone");
    expect(webhook.deleteById).toHaveBeenCalledWith("s1");
  });

  test("revoked consent still drops v1 deliveries", async () => {
    vi.mocked(oauthApp.hasConsent).mockResolvedValue(false);
    const send = vi.fn();
    expect((await webhookService.deliver(job, { attemptsMade: 0 }, { send })).status).toBe("dropped");
    expect(send).not.toHaveBeenCalled();
    expect(ledgerSync.getChanges).not.toHaveBeenCalled();
  });

  test("the signed body verifies with the documented algorithm", async () => {
    vi.mocked(ledgerSync.getChanges).mockResolvedValue(changes([entry({})]) as never);
    const send = vi.fn().mockResolvedValue(ok);
    await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    const input = send.mock.calls[0]![0];
    const t = 1766308500;
    const header = signWebhook(input.secret, input.body, t);
    expect(verifyWebhookSignature("whsec_x", header, input.body, t)).toBe(true);
    expect(verifyWebhookSignature("whsec_x", header, input.body + " ", t)).toBe(false);
  });

  test("legacy subscriptions still get the coalesced tab.changed ping", async () => {
    vi.mocked(webhook.getById).mockResolvedValue(sub({ format: "legacy" }) as never);
    vi.mocked((await import("data")).getSafeHeadSeq).mockResolvedValue(12);
    const send = vi.fn().mockResolvedValue(ok);
    await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(ledgerSync.getChanges).not.toHaveBeenCalled();
    expect(JSON.parse(send.mock.calls[0]![0].body)).toEqual({
      id: "evt_job", type: "tab.changed", tabId: "t1", cursor: "12", occurredAt: job.occurredAt,
    });
  });
});

describe("v1 deliver: backlogs and expiry", () => {
  test("a backlog bigger than one chunk is sent in full, advancing the watermark per chunk", async () => {
    vi.mocked(queue.getLastNotifiedSeq).mockResolvedValue(0);
    let n = 0;
    vi.mocked(ledgerSync.getChanges).mockImplementation((async () => {
      n++;
      return changes([entry({ seq: String(n), entityId: `e${n}` })], { nextCursor: String(n * 100), hasMore: n < 7 });
    }) as never);
    const send = vi.fn().mockResolvedValue(ok);
    const r = await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(r.status).toBe("succeeded");
    expect(send).toHaveBeenCalledTimes(7);
    expect(vi.mocked(queue.setLastNotifiedSeq).mock.calls.map((c) => c[2])).toEqual([500, 700]);
  });

  test("a failure mid-backlog keeps the watermark of the chunks already delivered", async () => {
    vi.mocked(queue.getLastNotifiedSeq).mockResolvedValue(0);
    let n = 0;
    vi.mocked(ledgerSync.getChanges).mockImplementation((async () => {
      n++;
      return changes([entry({ seq: String(n), entityId: `e${n}` })], { nextCursor: String(n * 100), hasMore: n < 7 });
    }) as never);
    let sent = 0;
    const send = vi.fn(async () => (++sent === 6 ? { kind: "retry" as const, error: "HTTP 503", statusCode: 503, durationMs: 1 } : ok));
    await expect(webhookService.deliver(job, { attemptsMade: 0 }, { send: send as never })).rejects.toThrow("HTTP 503");
    expect(vi.mocked(queue.setLastNotifiedSeq).mock.calls.map((c) => c[2])).toEqual([500]);
  });

  test("an expired watermark is recorded and skipped, not retried forever", async () => {
    const { LedgerSyncError, getSafeHeadSeq } = await import("data");
    vi.mocked(queue.getLastNotifiedSeq).mockResolvedValue(3);
    vi.mocked(getSafeHeadSeq).mockResolvedValue(900);
    vi.mocked(ledgerSync.getChanges).mockRejectedValue(new LedgerSyncError("cursor_expired", "old"));
    const send = vi.fn();
    const r = await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(r.status).toBe("skipped");
    expect(send).not.toHaveBeenCalled();
    expect(queue.setLastNotifiedSeq).toHaveBeenCalledWith("s1", "t1", 900);
    expect(webhook.updateDelivery).toHaveBeenCalledWith("d1", expect.objectContaining({ status: "skipped" }));
  });
});

describe("legacy put over a v1 subscription", () => {
  test("is refused with 409 and does not contact the URL", async () => {
    vi.mocked(webhook.get).mockResolvedValue(sub() as never);
    const send = vi.fn();
    const r = await webhookService.put("u1", "c1", "https://api.munzer.app/hook", { send: send as never });
    expect(!r.success && r.status).toBe(409);
    expect(send).not.toHaveBeenCalled();
    expect(webhook.upsert).not.toHaveBeenCalled();
  });
});

describe("fanout", () => {
  test("records the lower bound for v1 subscriptions only", async () => {
    vi.mocked(webhook.listActiveForUsers).mockResolvedValue([sub(), sub({ id: "s2", format: "legacy" })] as never);
    vi.mocked(webhook.createDelivery).mockResolvedValue("d");
    await webhookService.fanout({ tabId: "t1", seq: 10 });
    expect(queue.initLastNotifiedSeq).toHaveBeenCalledTimes(1);
    expect(queue.initLastNotifiedSeq).toHaveBeenCalledWith("s1", "t1", 9);
  });
});

describe("putV1", () => {
  test("stores format v1 and events; all nine events are stored as null", async () => {
    vi.mocked(webhook.get).mockResolvedValue(null);
    vi.mocked(webhook.upsert).mockResolvedValue({ row: sub(), created: true } as never);
    const a = await webhookService.putV1("u1", "c1", { url: "https://api.munzer.app/hook", events: ["tab.deleted", "expense.created", "expense.created"] }, { send: echo as never });
    expect(a.success && a.data.events).toEqual(["expense.created", "tab.deleted"]);
    expect(a.success && a.data.secret).toMatch(/^whsec_/);
    expect(webhook.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ format: "v1", events: ["expense.created", "tab.deleted"] }),
    );
    const b = await webhookService.putV1("u1", "c1", { url: "https://api.munzer.app/hook", events: [...WEBHOOK_EVENT_TYPES] }, { send: echo as never });
    expect(webhook.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ format: "v1", events: null }));
    expect(b.success && b.data.events).toEqual([...WEBHOOK_EVENT_TYPES]);
    await webhookService.putV1("u1", "c1", { url: "https://api.munzer.app/hook" }, { send: echo as never });
    expect(webhook.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ events: null }));
  });

  test("rejects unknown or empty events before contacting the URL", async () => {
    const send = vi.fn();
    const bad = await webhookService.putV1("u1", "c1", { url: "https://api.munzer.app/hook", events: ["expense.exploded"] }, { send });
    expect(!bad.success && bad.status).toBe(400);
    expect(!bad.success && bad.error).toContain("expense.created");
    expect((await webhookService.putV1("u1", "c1", { url: "https://api.munzer.app/hook", events: [] }, { send })).success).toBe(false);
    expect((await webhookService.putV1("u1", "c1", { url: "https://api.munzer.app/hook", events: "tab.deleted" }, { send })).success).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(webhook.upsert).not.toHaveBeenCalled();
  });

  test("legacy put still stores format legacy", async () => {
    vi.mocked(webhook.get).mockResolvedValue(null);
    vi.mocked(webhook.upsert).mockResolvedValue({ row: sub({ format: "legacy" }), created: true } as never);
    await webhookService.put("u1", "c1", "https://api.munzer.app/hook", { send: echo as never });
    expect(webhook.upsert).toHaveBeenCalledWith(expect.objectContaining({ format: "legacy", events: null }));
  });
});

describe("getV1 and listDeliveries", () => {
  test("getV1 resolves events and the latest delivery", async () => {
    vi.mocked(webhook.get).mockResolvedValue(sub() as never);
    vi.mocked(webhook.latestDelivery).mockResolvedValue({ createdAt: new Date("2026-12-20T00:00:00Z"), status: "succeeded" } as never);
    const r = await webhookService.getV1("u1", "c1");
    expect(r.success && r.data).toMatchObject({
      id: "s1",
      events: [...WEBHOOK_EVENT_TYPES],
      status: "active",
      lastStatus: "succeeded",
      lastDeliveryAt: new Date("2026-12-20T00:00:00Z"),
    });
    vi.mocked(webhook.get).mockResolvedValue(null);
    const none = await webhookService.getV1("u1", "c1");
    expect(!none.success && none.status).toBe(404);
  });

  const row = (n: number) => ({
    id: `d${n}`, subscriptionId: "s1", eventId: `evt_${n}`, tabId: "t1", status: "succeeded",
    attempts: 1, lastError: null, lastStatusCode: 200, createdAt: new Date(Date.UTC(2026, 11, 20, 0, 0, 60 - n)),
  });

  test("pages newest first with an opaque cursor", async () => {
    vi.mocked(webhook.get).mockResolvedValue(sub() as never);
    vi.mocked(webhook.listDeliveries).mockResolvedValueOnce([row(1), row(2), row(3)] as never);
    const first = await webhookService.listDeliveries("u1", "c1", { limit: 2 });
    expect(first.success && first.data.items.map((i) => i.id)).toEqual(["d1", "d2"]);
    expect(webhook.listDeliveries).toHaveBeenLastCalledWith("s1", { limit: 3, after: undefined });
    const cursor = first.success ? first.data.nextCursor : null;
    expect(cursor).toEqual(expect.any(String));
    vi.mocked(webhook.listDeliveries).mockResolvedValueOnce([row(3)] as never);
    const second = await webhookService.listDeliveries("u1", "c1", { limit: 2, cursor: cursor! });
    expect(second.success && second.data.nextCursor).toBeNull();
    expect(vi.mocked(webhook.listDeliveries).mock.calls[1]![1].after).toEqual({ createdAt: row(2).createdAt, id: "d2" });
  });

  test("clamps limit, rejects a bad cursor, 404s without a subscription", async () => {
    vi.mocked(webhook.get).mockResolvedValue(sub() as never);
    vi.mocked(webhook.listDeliveries).mockResolvedValue([] as never);
    await webhookService.listDeliveries("u1", "c1", { limit: 9999 });
    expect(webhook.listDeliveries).toHaveBeenLastCalledWith("s1", { limit: 201, after: undefined });
    const bad = await webhookService.listDeliveries("u1", "c1", { cursor: "not-a-cursor" });
    expect(!bad.success && bad.status).toBe(400);
    vi.mocked(webhook.get).mockResolvedValue(null);
    const none = await webhookService.listDeliveries("u1", "c1");
    expect(!none.success && none.status).toBe(404);
  });
});
