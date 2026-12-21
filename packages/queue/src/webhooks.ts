import { Queue, Worker, type Job, type Processor } from "bullmq";
import { Redis } from "ioredis";
import { getRedisConnection } from "./connection.js";

export const WEBHOOK_FANOUT_QUEUE_NAME = "webhook-fanout";
export const WEBHOOK_DELIVERY_QUEUE_NAME = "webhook-delivery";

/** Pings for a burst of changes inside this window become one delivery. */
export const WEBHOOK_COALESCE_DELAY_MS = 2000;
/** 8 attempts; with exponential backoff from this base the last retry is ~24h out. */
export const WEBHOOK_MAX_ATTEMPTS = 8;
export const WEBHOOK_BACKOFF_BASE_MS = 680_000;

export type WebhookFanoutJobData = { tabId: string; seq: number };

export type WebhookDeliveryJobData = {
  subscriptionId: string;
  tabId: string;
  /** Stable across retries: the receiver's idempotency key. */
  eventId: string;
  /** webhook_delivery row id (Tab-Delivery-Id). */
  deliveryId: string;
  /** Position of the change that queued this ping. */
  seq: number;
  occurredAt: string;
};

let fanoutQueue: Queue<WebhookFanoutJobData> | null = null;
let deliveryQueue: Queue<WebhookDeliveryJobData> | null = null;

export function getWebhookFanoutQueue(): Queue<WebhookFanoutJobData> {
  if (!fanoutQueue) {
    fanoutQueue = new Queue<WebhookFanoutJobData>(WEBHOOK_FANOUT_QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: 500,
        removeOnFail: 2000,
      },
    });
  }
  return fanoutQueue;
}

export function getWebhookDeliveryQueue(): Queue<WebhookDeliveryJobData> {
  if (!deliveryQueue) {
    deliveryQueue = new Queue<WebhookDeliveryJobData>(WEBHOOK_DELIVERY_QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: WEBHOOK_MAX_ATTEMPTS,
        backoff: { type: "exponential", delay: WEBHOOK_BACKOFF_BASE_MS },
        removeOnComplete: true,
        removeOnFail: 2000,
      },
    });
  }
  return deliveryQueue;
}

/** Queues fan-out for changes up to `seq` in a tab. */
export async function enqueueWebhookFanout(tabId: string, seq: number): Promise<void> {
  await getWebhookFanoutQueue().add("fanout", { tabId, seq });
}

export function deliveryJobId(subscriptionId: string, tabId: string): string {
  return `wh_${subscriptionId}_${tabId}`;
}

/**
 * Queues one delayed ping per (subscription, tab). While one is waiting or
 * retrying, further changes are folded into it (the payload is built when it
 * is sent, so it is never stale). While one is being sent, a follow-up ping
 * is queued so a change made mid-delivery is not lost.
 * Returns true when a new job was queued.
 */
export async function enqueueWebhookDelivery(
  data: WebhookDeliveryJobData,
): Promise<boolean> {
  const queue = getWebhookDeliveryQueue();
  const baseId = deliveryJobId(data.subscriptionId, data.tabId);
  const existing = await queue.getJob(baseId);
  let jobId = baseId;
  if (existing) {
    const state = await existing.getState();
    if (state === "delayed" || state === "waiting" || state === "prioritized") return false;
    if (state === "active") {
      const follow = await queue.getJob(`${baseId}_next`);
      if (follow) {
        const fs = await follow.getState();
        if (fs === "delayed" || fs === "waiting") return false;
        await follow.remove().catch(() => {});
      }
      jobId = `${baseId}_next`;
    } else {
      await existing.remove().catch(() => {});
    }
  }
  await queue.add("deliver", data, { jobId, delay: WEBHOOK_COALESCE_DELAY_MS });
  return true;
}

/** Drops pending (not yet sending) deliveries of a subscription. */
export async function cancelWebhookDeliveries(subscriptionId: string): Promise<number> {
  const queue = getWebhookDeliveryQueue();
  const jobs = await queue.getJobs(["delayed", "waiting", "prioritized"], 0, 1000);
  let n = 0;
  for (const job of jobs) {
    if (job.data.subscriptionId !== subscriptionId) continue;
    try {
      await job.remove();
      n++;
    } catch {
      // already picked up; the processor re-checks the subscription
    }
  }
  return n;
}

export type WebhookFanoutProcessor = Processor<WebhookFanoutJobData>;
export type WebhookDeliveryProcessor = Processor<WebhookDeliveryJobData>;

export function createWebhookFanoutWorker(
  processor: WebhookFanoutProcessor,
): Worker<WebhookFanoutJobData> {
  return new Worker<WebhookFanoutJobData>(WEBHOOK_FANOUT_QUEUE_NAME, processor, {
    connection: getRedisConnection(),
    concurrency: 5,
  });
}

export function createWebhookDeliveryWorker(
  processor: WebhookDeliveryProcessor,
): Worker<WebhookDeliveryJobData> {
  return new Worker<WebhookDeliveryJobData>(WEBHOOK_DELIVERY_QUEUE_NAME, processor, {
    connection: getRedisConnection(),
    concurrency: 10,
  });
}

export type { Job };

let redisClient: Redis | null = null;
function redis(): Redis {
  if (!redisClient) {
    redisClient = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: 500,
    });
    redisClient.on("error", () => {});
  }
  return redisClient;
}

const lastKey = (subscriptionId: string, tabId: string) => `wh:last:${subscriptionId}:${tabId}`;

/** Highest cursor a subscription was already pinged about for a tab. Fails open (null). */
export async function getLastNotifiedSeq(subscriptionId: string, tabId: string): Promise<number | null> {
  try {
    const v = await redis().get(lastKey(subscriptionId, tabId));
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}

export async function setLastNotifiedSeq(subscriptionId: string, tabId: string, seq: number): Promise<void> {
  try {
    await redis().set(lastKey(subscriptionId, tabId), String(seq), "EX", 7 * 24 * 3600);
  } catch {
    // best effort
  }
}

/**
 * Sets the "notified up to" mark only when none exists (v1 subscriptions use it
 * as the lower bound of the first send). Best effort.
 */
export async function initLastNotifiedSeq(subscriptionId: string, tabId: string, seq: number): Promise<void> {
  try {
    await redis().set(lastKey(subscriptionId, tabId), String(seq), "EX", 7 * 24 * 3600, "NX");
  } catch {
    // best effort
  }
}

const annKey = (seq: number) => `wh:ann:${seq}`;

/** Remembers which change rows were fanned out right after commit, so the sweeper skips them. */
export async function markSeqsAnnounced(seqs: number[]): Promise<void> {
  if (seqs.length === 0) return;
  try {
    const pipe = redis().pipeline();
    for (const s of seqs) pipe.set(annKey(s), "1", "EX", 600);
    await pipe.exec();
  } catch {
    // best effort: the sweeper then fans out again, which is harmless
  }
}

/** The subset of `seqs` that was not announced. Fails open (returns all). */
export async function filterUnannouncedSeqs(seqs: number[]): Promise<number[]> {
  if (seqs.length === 0) return [];
  try {
    const vals = await redis().mget(...seqs.map(annKey));
    return seqs.filter((_, i) => vals[i] === null);
  } catch {
    return seqs;
  }
}
