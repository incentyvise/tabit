import { beforeEach, describe, expect, test, vi } from "vitest";

type FakeJob = { id: string; data: Record<string, unknown>; state: string; remove: () => Promise<void> };
const jobs = new Map<string, FakeJob>();

class FakeQueue {
  async getJob(id: string) {
    const j = jobs.get(id);
    return j ? { ...j, getState: async () => j.state, remove: j.remove } : undefined;
  }
  async add(_name: string, data: Record<string, unknown>, opts: { jobId: string; delay: number }) {
    jobs.set(opts.jobId, {
      id: opts.jobId,
      data: { ...data, delay: opts.delay },
      state: "delayed",
      remove: async () => void jobs.delete(opts.jobId),
    });
  }
  async getJobs() {
    return [...jobs.values()].map((j) => ({ data: j.data, remove: j.remove }));
  }
}
vi.mock("./backend.js", () => ({ pgQueue: () => new FakeQueue(), pgWorker: () => ({}) }));
vi.mock("./connection.js", () => ({ getQueueConnection: () => ({}), getKvPool: () => ({}) }));

const q = await import("./webhooks.js");

const data = (over = {}) => ({
  subscriptionId: "s1",
  tabId: "t1",
  eventId: "e",
  deliveryId: "d",
  seq: 1,
  occurredAt: "",
  ...over,
});

beforeEach(() => jobs.clear());

describe("delivery coalescing", () => {
  test("ten quick changes queue one delayed delivery", async () => {
    const results = [];
    for (let i = 0; i < 10; i++) results.push(await q.enqueueWebhookDelivery(data({ seq: i })));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(jobs.size).toBe(1);
    expect(jobs.get(q.deliveryJobId("s1", "t1"))!.data.delay).toBe(q.WEBHOOK_COALESCE_DELAY_MS);
  });
  test("different tabs or subscriptions are separate deliveries", async () => {
    await q.enqueueWebhookDelivery(data());
    await q.enqueueWebhookDelivery(data({ tabId: "t2" }));
    await q.enqueueWebhookDelivery(data({ subscriptionId: "s2" }));
    expect(jobs.size).toBe(3);
  });
  test("a change during an in-flight delivery queues exactly one follow-up", async () => {
    await q.enqueueWebhookDelivery(data());
    jobs.get(q.deliveryJobId("s1", "t1"))!.state = "active";
    expect(await q.enqueueWebhookDelivery(data({ seq: 2 }))).toBe(true);
    expect(await q.enqueueWebhookDelivery(data({ seq: 3 }))).toBe(false);
    expect(jobs.size).toBe(2);
  });
  test("a retrying (delayed) delivery absorbs new changes", async () => {
    await q.enqueueWebhookDelivery(data());
    expect(await q.enqueueWebhookDelivery(data({ seq: 9 }))).toBe(false);
  });
  test("cancelling drops pending deliveries of a subscription only", async () => {
    await q.enqueueWebhookDelivery(data());
    await q.enqueueWebhookDelivery(data({ subscriptionId: "s2" }));
    expect(await q.cancelWebhookDeliveries("s1")).toBe(1);
    expect([...jobs.keys()]).toEqual([q.deliveryJobId("s2", "t1")]);
  });
  test("retry budget is about 24h over 8 attempts", () => {
    let total = 0;
    for (let n = 1; n < q.WEBHOOK_MAX_ATTEMPTS; n++) total += q.WEBHOOK_BACKOFF_BASE_MS * 2 ** (n - 1);
    expect(total / 3_600_000).toBeGreaterThan(23);
    expect(total / 3_600_000).toBeLessThan(25);
  });
});
