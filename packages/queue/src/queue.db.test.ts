/**
 * Rate limits, webhook marks and the BullMQ PostgreSQL backend against a real
 * Postgres with the app migrations applied.
 *
 * Run with `pnpm test:db` (needs TEST_DATABASE_URL; fails if it is missing).
 * Otherwise skipped unless TEST_DATABASE_URL is set
 * (e.g. `TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55432/tabit_test`).
 * Every test uses fresh ids, so it can run against a shared dev database.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS) {
  throw new Error("REQUIRE_DB_TESTS is set but TEST_DATABASE_URL is not");
}
if (url) process.env.DATABASE_URL = url;

const d = describe.skipIf(!url);

type Q = typeof import("./index.js");
let q: Q;

beforeAll(async () => {
  if (!url) return;
  q = await import("./index.js");
});

afterAll(async () => {
  if (!url || !q) return;
  await Promise.all([
    q.getWebhookDeliveryQueue().close(),
    q.getWebhookFanoutQueue().close(),
    q.getNotificationsQueue().close(),
  ]);
  await q.getKvPool().end();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

d("rate limits", () => {
  test("allows exactly `limit` of many concurrent hits", async () => {
    const key = `t:${randomUUID()}`;
    const results = await Promise.all(Array.from({ length: 50 }, () => q.consumeRateLimit(key, 10, 60)));
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    const denied = results.find((r) => !r.allowed)!;
    expect(denied.retryAfterSec).toBeGreaterThan(0);
    expect(denied.retryAfterSec).toBeLessThanOrEqual(60);
    expect(denied.remaining).toBe(0);
  });

  test("reports remaining and resets after the window", async () => {
    const key = `t:${randomUUID()}`;
    expect(await q.consumeRateLimit(key, 2, 1)).toMatchObject({ allowed: true, remaining: 1, resetSec: 1 });
    expect(await q.consumeRateLimit(key, 2, 1)).toMatchObject({ allowed: true, remaining: 0 });
    expect((await q.consumeRateLimit(key, 2, 1)).allowed).toBe(false);
    await sleep(1100);
    expect(await q.consumeRateLimit(key, 2, 1)).toMatchObject({ allowed: true, remaining: 1 });
  });

  test("peek does not count a hit", async () => {
    const key = `t:${randomUUID()}`;
    expect((await q.peekRateLimit(key, 1)).allowed).toBe(true);
    expect((await q.peekRateLimit(key, 1)).allowed).toBe(true);
    await q.consumeRateLimit(key, 1, 60);
    const peek = await q.peekRateLimit(key, 1);
    expect(peek.allowed).toBe(false);
    expect(peek.retryAfterSec).toBeGreaterThan(0);
  });

  test("cooldowns", async () => {
    const key = randomUUID();
    expect((await q.peekCooldown(key)).allowed).toBe(true);
    expect((await q.consumeCooldown(key, 60)).allowed).toBe(true);
    expect((await q.peekCooldown(key)).allowed).toBe(false);
    expect((await q.consumeCooldown(key, 60)).allowed).toBe(false);
  });

  test("prune removes only expired rows", async () => {
    const live = `t:${randomUUID()}`;
    const dead = `t:${randomUUID()}`;
    await q.consumeRateLimit(live, 5, 60);
    await q.consumeRateLimit(dead, 5, 1);
    await sleep(1100);
    await q.pruneExpiredKv();
    const { rows } = await q.getKvPool().query(`SELECT key FROM rate_limit WHERE key = ANY($1)`, [[live, dead]]);
    expect(rows.map((r) => r.key)).toEqual([live]);
  });
});

d("webhook marks", () => {
  async function fixture() {
    const id = randomUUID();
    const pool = q.getKvPool();
    await pool.query(`INSERT INTO "user" (id, email, name) VALUES ($1, $2, 'T')`, [id, `${id}@test.local`]);
    await pool.query(`INSERT INTO tab (id, name) VALUES ($1, 'T')`, [id]);
    await pool.query(
      `INSERT INTO webhook_subscription (id, "clientId", "userId", url, secret) VALUES ($1, $1, $1, 'https://x.test', 's')`,
      [id],
    );
    return id;
  }

  test("init only sets a missing mark; set overwrites", async () => {
    const id = await fixture();
    expect(await q.getLastNotifiedSeq(id, id)).toBeNull();
    await q.initLastNotifiedSeq(id, id, 5);
    await q.initLastNotifiedSeq(id, id, 9);
    expect(await q.getLastNotifiedSeq(id, id)).toBe(5);
    await q.setLastNotifiedSeq(id, id, 12);
    expect(await q.getLastNotifiedSeq(id, id)).toBe(12);
  });

  test("announced seqs are filtered out", async () => {
    const base = Math.floor(Math.random() * 1e12);
    await q.markSeqsAnnounced([base, base + 1]);
    expect(await q.filterUnannouncedSeqs([base, base + 1, base + 2])).toEqual([base + 2]);
  });
});

d("BullMQ on Postgres", () => {
  const delivery = (subscriptionId: string, seq = 1) => ({
    subscriptionId,
    tabId: "tab",
    eventId: "e",
    deliveryId: "d",
    seq,
    occurredAt: new Date().toISOString(),
  });

  test("a burst of pings is one delayed delivery; cancel removes it", async () => {
    const sub = randomUUID();
    const queued = [];
    for (let i = 0; i < 20; i++) queued.push(await q.enqueueWebhookDelivery(delivery(sub, i)));
    expect(queued.filter(Boolean)).toHaveLength(1);
    const job = await q.getWebhookDeliveryQueue().getJob(q.deliveryJobId(sub, "tab"));
    expect(await job?.getState()).toBe("delayed");
    expect(await q.cancelWebhookDeliveries(sub)).toBe(1);
    expect(await q.getWebhookDeliveryQueue().getJob(q.deliveryJobId(sub, "tab"))).toBeFalsy();
  });

  test("a ping during an active delivery queues exactly one follow-up", async () => {
    const sub = randomUUID();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const started: string[] = [];
    const worker = q.createWebhookDeliveryWorker(async (job) => {
      if (job.data.subscriptionId !== sub) return;
      started.push(String(job.id));
      if (started.length === 1) await held;
    });
    void worker.run();
    try {
      expect(await q.enqueueWebhookDelivery(delivery(sub))).toBe(true);
      const base = q.deliveryJobId(sub, "tab");
      for (let i = 0; i < 100 && started.length === 0; i++) await sleep(100);
      expect(started).toEqual([base]);
      expect(await (await q.getWebhookDeliveryQueue().getJob(base))?.getState()).toBe("active");

      expect(await q.enqueueWebhookDelivery(delivery(sub, 2))).toBe(true);
      expect(await q.enqueueWebhookDelivery(delivery(sub, 3))).toBe(false);
      expect(await (await q.getWebhookDeliveryQueue().getJob(`${base}_next`))?.getState()).toBe("delayed");

      release();
      for (let i = 0; i < 100 && started.length < 2; i++) await sleep(100);
      expect(started).toEqual([base, `${base}_next`]);
    } finally {
      release();
      await worker.close();
    }
  }, 30_000);

  test("failed jobs retry with backoff and show in admin queries", async () => {
    const queue = q.getNotificationsQueue();
    const userId = randomUUID();
    let attempts = 0;
    const worker = q.createNotificationsWorker(async (job) => {
      if (job.data.userId !== userId) return;
      attempts++;
      throw new Error("boom");
    });
    void worker.run();
    try {
      await queue.add(
        "deliver",
        { userId, payload: { type: "poke" } as never },
        { attempts: 2, backoff: { type: "fixed", delay: 100 } },
      );
      for (let i = 0; i < 100 && attempts < 2; i++) await sleep(100);
      await sleep(300);
      expect(attempts).toBe(2);
      const failed = await queue.getJobs(["failed"], 0, 49);
      const mine = failed.find((j) => j.data.userId === userId);
      expect(mine?.failedReason).toBe("boom");
      const counts = await queue.getJobCounts("waiting", "active", "completed", "failed", "delayed");
      expect(counts.failed).toBeGreaterThan(0);
      expect(await queue.isPaused()).toBe(false);
      await mine!.remove();
    } finally {
      await worker.close();
    }
  }, 30_000);
});

d("queue admin", () => {
  test("says when a retry runs, counted from the failure and not from when the job was added", async () => {
    const queue = q.getNotificationsQueue();
    const userId = randomUUID();
    let failedAt = 0;
    const worker = q.createNotificationsWorker(async (job) => {
      if (job.data.userId !== userId) return;
      failedAt = Date.now();
      throw new Error("boom");
    });
    void worker.run();
    const added = await queue.add(
      "deliver",
      { userId, payload: { type: "poke" } as never },
      // Added an hour ago.
      { attempts: 2, backoff: { type: "fixed", delay: 600_000 }, timestamp: Date.now() - 3_600_000 },
    );
    try {
      let mine: Awaited<ReturnType<typeof q.queueAdmin.jobs>>["items"][number] | undefined;
      for (let i = 0; i < 100 && !mine; i++) {
        await sleep(100);
        mine = (await q.queueAdmin.jobs("notifications", "delayed", 200, 0)).items.find((j) => j.id === added.id);
      }
      expect(Math.abs(mine!.runsAt! - (failedAt + 600_000))).toBeLessThan(5000);
    } finally {
      await worker.close();
      await queue.remove(added.id!);
    }
  }, 30_000);
});

d("realtime over LISTEN/NOTIFY", () => {
  test("delivers published events; oversized ones become resync", async () => {
    const received: { userId: string; type: string }[] = [];
    const listener = q.listenRealtime({
      onMessage: (m) => received.push({ userId: m.userId, type: m.payload.type }),
      onReconnect: () => {},
    });
    try {
      await listener.ready;
      const userId = randomUUID();
      await q.publishRealtime(userId, { type: "poke" } as never);
      await q.publishRealtime(userId, { type: "poke", note: "x".repeat(10_000) } as never);
      for (let i = 0; i < 50 && received.filter((r) => r.userId === userId).length < 2; i++) await sleep(50);
      expect(received.filter((r) => r.userId === userId)).toEqual([
        { userId, type: "poke" },
        { userId, type: "resync" },
      ]);
    } finally {
      await listener.close();
    }
  });

  test("reconnects after the connection is killed and reports it", async () => {
    let reconnects = 0;
    const received: string[] = [];
    const listener = q.listenRealtime({
      onMessage: (m) => received.push(m.userId),
      onReconnect: () => reconnects++,
    });
    try {
      await listener.ready;
      await q
        .getKvPool()
        .query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query = 'LISTEN tab_realtime'`);
      for (let i = 0; i < 60 && reconnects === 0; i++) await sleep(100);
      expect(reconnects).toBe(1);
      const userId = randomUUID();
      await q.publishRealtime(userId, { type: "poke" } as never);
      for (let i = 0; i < 50 && !received.includes(userId); i++) await sleep(50);
      expect(received).toContain(userId);
    } finally {
      await listener.close();
    }
  }, 15_000);
});
