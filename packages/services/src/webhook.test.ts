import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("data", () => ({
  webhook: {
    get: vi.fn(),
    getById: vi.fn(),
    upsert: vi.fn(),
    setSecret: vi.fn(),
    deleteById: vi.fn(),
    listActiveForUsers: vi.fn(),
    tabAudience: vi.fn(),
    markSuccess: vi.fn(),
    markFailure: vi.fn(),
    disable: vi.fn(),
    createDelivery: vi.fn(),
    updateDelivery: vi.fn(),
    deleteDelivery: vi.fn(),
    listUnfannedChanges: vi.fn(),
    pruneDeliveries: vi.fn(),
  },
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
  enqueueWebhookDelivery: vi.fn(),
  enqueueWebhookFanout: vi.fn(),
  getLastNotifiedSeq: vi.fn().mockResolvedValue(null),
  filterUnannouncedSeqs: vi.fn(async (s: number[]) => s),
  markSeqsAnnounced: vi.fn(),
  setLastNotifiedSeq: vi.fn(),
  WEBHOOK_MAX_ATTEMPTS: 8,
}));

const { webhook, oauthApp, user, getSafeHeadSeq, getFannedOutSeq, setFannedOutSeq } = await import("data");
const queue = await import("queue");
const { webhookService, DISABLE_AFTER_FAILING_MS } = await import("./webhook.js");
const { encryptWebhookSecret } = await import("./webhook-crypto.js");

const client = { clientId: "c1", disabled: false, redirectUris: ["https://munzer.app/cb"], uri: null };
const sub = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  clientId: "c1",
  userId: "u1",
  url: "https://api.munzer.app/hook?x=secret",
  secret: encryptWebhookSecret("whsec_x"),
  createdAt: new Date(),
  lastSuccessAt: null,
  lastFailureAt: null,
  failureCount: 0,
  failingSince: null,
  disabledAt: null,
  disabledReason: null,
  ...over,
});
const job = { subscriptionId: "s1", tabId: "t1", eventId: "evt_1", deliveryId: "d1", seq: 10, occurredAt: "2026-12-21T09:15:00Z" };
const ok = { kind: "ok" as const, statusCode: 200, durationMs: 5 };
/** A receiver that proves it owns the URL by echoing the challenge. */
const echo = vi.fn(async (i: { body: string }) => ({
  ...ok,
  body: JSON.stringify({ challenge: JSON.parse(i.body).challenge }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(oauthApp.getClient).mockResolvedValue(client as never);
  vi.mocked(oauthApp.hasConsent).mockResolvedValue(true);
  vi.mocked(user.getAccessStatus).mockResolvedValue("ok");
  vi.mocked(webhook.getById).mockResolvedValue(sub() as never);
  vi.mocked(webhook.tabAudience).mockResolvedValue({ current: ["u1"], removed: new Map() });
  vi.mocked(webhook.markFailure).mockResolvedValue({ failureCount: 0, failingSince: new Date() });
  vi.mocked(getSafeHeadSeq).mockResolvedValue(12);
  vi.mocked(queue.getLastNotifiedSeq).mockResolvedValue(null);
});

describe("subscription PUT", () => {
  test("create returns the secret once; update does not", async () => {
    vi.mocked(webhook.upsert).mockResolvedValueOnce({ row: sub(), created: true } as never);
    const a = await webhookService.put("u1", "c1", "https://api.munzer.app/hook", { send: echo as never });
    expect(a.success && a.data.secret).toMatch(/^whsec_/);
    vi.mocked(webhook.upsert).mockResolvedValueOnce({ row: sub(), created: false } as never);
    const b = await webhookService.put("u1", "c1", "https://api.munzer.app/hook", { send: echo as never });
    expect(b.success && b.data.secret).toBeUndefined();
  });
  test("stores the secret encrypted", async () => {
    vi.mocked(webhook.upsert).mockResolvedValueOnce({ row: sub(), created: true } as never);
    const r = await webhookService.put("u1", "c1", "https://api.munzer.app/hook", { send: echo as never });
    const stored = vi.mocked(webhook.upsert).mock.calls[0]![0].secret;
    expect(stored.startsWith("v1:")).toBe(true);
    expect(r.success && stored.includes(r.data.secret!)).toBe(false);
  });
  test("a URL that does not echo the challenge is refused and nothing is stored", async () => {
    const silent = vi.fn().mockResolvedValue(ok);
    const r = await webhookService.put("u1", "c1", "https://api.munzer.app/hook", { send: silent });
    expect(r.success).toBe(false);
    expect(webhook.upsert).not.toHaveBeenCalled();
    const unreachable = vi.fn().mockResolvedValue({ kind: "retry", statusCode: null, error: "timed out", durationMs: 1 });
    expect((await webhookService.put("u1", "c1", "https://api.munzer.app/hook", { send: unreachable })).success).toBe(false);
  });
  test("rejects a host the client doesn't own", async () => {
    const r = await webhookService.put("u1", "c1", "https://evil.com/hook");
    expect(r.success).toBe(false);
    expect(webhook.upsert).not.toHaveBeenCalled();
  });
  test("saving goes through upsert, which re-enables a disabled subscription", async () => {
    vi.mocked(webhook.upsert).mockResolvedValueOnce({ row: sub(), created: false } as never);
    await webhookService.put("u1", "c1", "https://api.munzer.app/hook", { send: echo as never });
    expect(webhook.upsert).toHaveBeenCalledWith(expect.objectContaining({ clientId: "c1", userId: "u1" }));
  });
});

describe("deliver", () => {
  test("success clears failures and records the cursor", async () => {
    const send = vi.fn().mockResolvedValue(ok);
    const r = await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(r.status).toBe("succeeded");
    expect(webhook.markSuccess).toHaveBeenCalledWith("s1");
    const body = JSON.parse(send.mock.calls[0]![0].body);
    expect(body).toEqual({ id: "evt_1", type: "tab.changed", tabId: "t1", cursor: "12", occurredAt: job.occurredAt });
    expect(send.mock.calls[0]![0].secret).toBe("whsec_x");
  });
  test("a non-2xx throws so the queue retries with backoff", async () => {
    const send = vi.fn().mockResolvedValue({ kind: "retry", statusCode: 500, error: "HTTP 500", durationMs: 1 });
    await expect(webhookService.deliver(job, { attemptsMade: 2 }, { send })).rejects.toThrow("HTTP 500");
    expect(webhook.markFailure).toHaveBeenCalledWith("s1", { final: false });
    expect(webhook.updateDelivery).toHaveBeenCalledWith("d1", expect.objectContaining({ status: "retrying", attempts: 3 }));
  });
  test("the last attempt counts as a failure", async () => {
    const send = vi.fn().mockResolvedValue({ kind: "retry", statusCode: null, error: "timed out", durationMs: 1 });
    await expect(webhookService.deliver(job, { attemptsMade: 7, maxAttempts: 8 }, { send })).rejects.toThrow();
    expect(webhook.markFailure).toHaveBeenCalledWith("s1", { final: true });
    expect(webhook.updateDelivery).toHaveBeenCalledWith("d1", expect.objectContaining({ status: "failed" }));
  });
  test("410 deletes the subscription and does not retry", async () => {
    const send = vi.fn().mockResolvedValue({ kind: "gone", statusCode: 410, durationMs: 1 });
    const r = await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(r.status).toBe("gone");
    expect(webhook.deleteById).toHaveBeenCalledWith("s1");
  });
  test("3 days of continuous failure disables the subscription", async () => {
    vi.mocked(webhook.markFailure).mockResolvedValue({
      failureCount: 5,
      failingSince: new Date(Date.now() - DISABLE_AFTER_FAILING_MS - 1000),
    });
    const send = vi.fn().mockResolvedValue({ kind: "retry", statusCode: 500, error: "HTTP 500", durationMs: 1 });
    await expect(webhookService.deliver(job, { attemptsMade: 0 }, { send })).rejects.toThrow();
    expect(webhook.disable).toHaveBeenCalledWith("s1", expect.stringContaining("3 days"));
  });
  test("a secret that can't be decrypted disables the subscription instead of throwing", async () => {
    vi.mocked(webhook.getById).mockResolvedValue(sub({ secret: "v1:AAAA:AAAA:AAAA" }) as never);
    const send = vi.fn();
    const r = await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(r.status).toBe("dropped");
    expect(send).not.toHaveBeenCalled();
    expect(webhook.disable).toHaveBeenCalledWith("s1", expect.stringContaining("can't be decrypted"));
  });

  test("revoked consent drops the ping and removes the subscription", async () => {
    vi.mocked(oauthApp.hasConsent).mockResolvedValue(false);
    const send = vi.fn();
    const r = await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(r.status).toBe("dropped");
    expect(send).not.toHaveBeenCalled();
    expect(webhook.deleteById).toHaveBeenCalledWith("s1");
  });
  test("a disabled client stops delivery", async () => {
    vi.mocked(oauthApp.getClient).mockResolvedValue({ ...client, disabled: true } as never);
    const send = vi.fn();
    expect((await webhookService.deliver(job, { attemptsMade: 0 }, { send })).status).toBe("dropped");
    expect(send).not.toHaveBeenCalled();
  });
  test("a banned user gets nothing", async () => {
    vi.mocked(user.getAccessStatus).mockResolvedValue("banned");
    const send = vi.fn();
    expect((await webhookService.deliver(job, { attemptsMade: 0 }, { send })).status).toBe("dropped");
    expect(send).not.toHaveBeenCalled();
  });
  test("a tab the user is no longer in (and wasn't just removed from) gets nothing", async () => {
    vi.mocked(webhook.tabAudience).mockResolvedValue({ current: ["someone-else"], removed: new Map() });
    const send = vi.fn();
    expect((await webhookService.deliver(job, { attemptsMade: 0 }, { send })).status).toBe("dropped");
    expect(send).not.toHaveBeenCalled();
  });
  test("someone removed from the tab hears only about changes up to their removal", async () => {
    vi.mocked(webhook.tabAudience).mockResolvedValue({ current: ["other"], removed: new Map([["u1", 8]]) });
    const send = vi.fn();
    // job.seq 10 is a later change: dropped
    expect((await webhookService.deliver(job, { attemptsMade: 0 }, { send })).status).toBe("dropped");
    expect(send).not.toHaveBeenCalled();
    // a change at or before the removal still goes out once
    send.mockResolvedValue(ok);
    expect((await webhookService.deliver({ ...job, seq: 8 }, { attemptsMade: 0 }, { send })).status).toBe("succeeded");
  });
  test("the ping cursor is the settled head, not the raw head", async () => {
    vi.mocked(getSafeHeadSeq).mockResolvedValue(7);
    const send = vi.fn().mockResolvedValue(ok);
    await webhookService.deliver(job, { attemptsMade: 0 }, { send });
    expect(JSON.parse(send.mock.calls[0]![0].body).cursor).toBe("7");
    expect(queue.setLastNotifiedSeq).toHaveBeenCalledWith("s1", "t1", 7);
  });
  test("a change below an earlier ping's cursor is not skipped when that cursor was behind it", async () => {
    // earlier ping stored settled head 80; this change (seq 90) is newer than that
    vi.mocked(queue.getLastNotifiedSeq).mockResolvedValue(80);
    const send = vi.fn().mockResolvedValue(ok);
    expect((await webhookService.deliver({ ...job, seq: 90 }, { attemptsMade: 0 }, { send })).status).toBe("succeeded");
  });
  test("a deleted subscription drops queued pings", async () => {
    vi.mocked(webhook.getById).mockResolvedValue(null);
    const send = vi.fn();
    expect((await webhookService.deliver(job, { attemptsMade: 0 }, { send })).status).toBe("dropped");
    expect(send).not.toHaveBeenCalled();
  });
  test("a duplicate fan-out for an already announced change is skipped", async () => {
    vi.mocked(queue.getLastNotifiedSeq).mockResolvedValue(10);
    const send = vi.fn();
    expect((await webhookService.deliver(job, { attemptsMade: 0 }, { send })).status).toBe("skipped");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("fanout and coalescing", () => {
  test("one delivery per active subscriber; coalesced ones leave no row behind", async () => {
    vi.mocked(webhook.tabAudience).mockResolvedValue({ current: ["u1", "u2"], removed: new Map() });
    vi.mocked(webhook.listActiveForUsers).mockResolvedValue([sub({ id: "s1" }), sub({ id: "s2", userId: "u2" })] as never);
    vi.mocked(webhook.createDelivery).mockResolvedValueOnce("d1").mockResolvedValueOnce("d2");
    vi.mocked(queue.enqueueWebhookDelivery).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const r = await webhookService.fanout({ tabId: "t1", seq: 5 });
    expect(r).toEqual({ queued: 1, coalesced: 1 });
    expect(webhook.deleteDelivery).toHaveBeenCalledWith("d2");
    expect(webhook.listActiveForUsers).toHaveBeenCalledWith(["u1", "u2"]);
  });
});

describe("sweep", () => {
  test("re-enqueues old unannounced changes once per tab and advances the watermark", async () => {
    const old = new Date(Date.now() - 60_000);
    vi.mocked(getFannedOutSeq).mockResolvedValue(3);
    vi.mocked(webhook.listUnfannedChanges).mockResolvedValue([
      { seq: 4, tabId: "t1", createdAt: old },
      { seq: 5, tabId: "t1", createdAt: old },
      { seq: 6, tabId: "t2", createdAt: old },
      { seq: 7, tabId: "t3", createdAt: new Date() }, // too fresh: left for the listener
    ]);
    const r = await webhookService.sweep();
    expect(r).toEqual({ tabs: 2, upTo: 6 });
    expect(queue.enqueueWebhookFanout).toHaveBeenCalledWith("t1", 5);
    expect(queue.enqueueWebhookFanout).toHaveBeenCalledWith("t2", 6);
    expect(setFannedOutSeq).toHaveBeenCalledWith(6);
  });
  test("rows already announced after commit are not fanned out again", async () => {
    const old = new Date(Date.now() - 60_000);
    vi.mocked(getFannedOutSeq).mockResolvedValue(3);
    vi.mocked(webhook.listUnfannedChanges).mockResolvedValue([
      { seq: 4, tabId: "t1", createdAt: old },
      { seq: 5, tabId: "t2", createdAt: old },
    ]);
    vi.mocked(queue.filterUnannouncedSeqs).mockResolvedValueOnce([5]);
    const r = await webhookService.sweep();
    expect(r).toEqual({ tabs: 1, upTo: 5 });
    expect(queue.enqueueWebhookFanout).toHaveBeenCalledTimes(1);
    expect(queue.enqueueWebhookFanout).toHaveBeenCalledWith("t2", 5);
  });
});

describe("test ping", () => {
  test("sends a ping with no tabId", async () => {
    vi.mocked(webhook.get).mockResolvedValue(sub() as never);
    const send = vi.fn().mockResolvedValue(ok);
    const r = await webhookService.test("u1", "c1", { send });
    expect(r.success && r.data.delivered).toBe(true);
    const body = JSON.parse(send.mock.calls[0]![0].body);
    expect(body.type).toBe("ping");
    expect(body.tabId).toBeUndefined();
  });
});
