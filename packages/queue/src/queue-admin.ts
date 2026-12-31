import type { Job } from "bullmq";
import type { PgQueue } from "./backend.js";
import { getKvPool } from "./connection.js";
import { getNotificationsQueue, NOTIFICATIONS_QUEUE_NAME } from "./notifications.js";
import {
  getWebhookDeliveryQueue,
  getWebhookFanoutQueue,
  WEBHOOK_DELIVERY_QUEUE_NAME,
  WEBHOOK_FANOUT_QUEUE_NAME,
} from "./webhooks.js";

/** What the admin console needs to look at and act on the queues. */

export const QUEUE_NAMES = [
  NOTIFICATIONS_QUEUE_NAME,
  WEBHOOK_FANOUT_QUEUE_NAME,
  WEBHOOK_DELIVERY_QUEUE_NAME,
] as const;
export type QueueName = (typeof QUEUE_NAMES)[number];

export const JOB_STATES = ["failed", "waiting", "active", "delayed", "completed"] as const;
export type JobState = (typeof JOB_STATES)[number];

export type QueueJob = {
  id: string;
  userId: string | null;
  tabId: string | null;
  /** Notification type, or null for webhook jobs. */
  type: string | null;
  attemptsMade: number;
  maxAttempts: number;
  failedReason: string | null;
  stack: string | null;
  createdAt: number;
  finishedAt: number | null;
  /** When a delayed job runs next. */
  runsAt: number | null;
  data: Record<string, unknown>;
};

export type QueueSummary = {
  name: QueueName;
  isPaused: boolean;
  counts: Record<JobState, number>;
};

const queues: Record<QueueName, () => PgQueue<unknown>> = {
  [NOTIFICATIONS_QUEUE_NAME]: () => getNotificationsQueue() as PgQueue<unknown>,
  [WEBHOOK_FANOUT_QUEUE_NAME]: () => getWebhookFanoutQueue() as PgQueue<unknown>,
  [WEBHOOK_DELIVERY_QUEUE_NAME]: () => getWebhookDeliveryQueue() as PgQueue<unknown>,
};

const text = (v: unknown): string | null => (typeof v === "string" ? v : null);

export function describeJob(job: Pick<Job, "id" | "data" | "opts" | "attemptsMade" | "failedReason" | "stacktrace" | "timestamp" | "finishedOn">, runsAt: number | null = null): QueueJob {
  // The trace context is only useful to the worker.
  const { traceContext: _, ...data } = (job.data ?? {}) as Record<string, unknown>;
  const payload = (data.payload ?? {}) as Record<string, unknown>;
  return {
    id: job.id ?? "",
    userId: text(data.userId),
    tabId: text(data.tabId) ?? text(payload.tabId),
    type: text(payload.type),
    attemptsMade: job.attemptsMade,
    maxAttempts: job.opts?.attempts ?? 1,
    failedReason: job.failedReason || null,
    stack: job.stacktrace?.[job.stacktrace.length - 1] ?? null,
    createdAt: job.timestamp,
    finishedAt: job.finishedOn ?? null,
    runsAt,
    data,
  };
}

/**
 * When delayed jobs run next. BullMQ stores the time but leaves it off the job,
 * which only has its latest delay and not what that counts from.
 */
async function runTimes(name: QueueName, ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const { rows } = await getKvPool().query<{ id: string; at: string }>(
    `SELECT id, process_at_ms AS at FROM bullmq.job
      WHERE queue = $1 AND id = ANY($2) AND state = 'delayed' AND process_at_ms IS NOT NULL`,
    [name, ids],
  );
  return new Map(rows.map((r) => [r.id, Number(r.at)]));
}

async function requireJob(name: QueueName, id: string) {
  return (await queues[name]().getJob(id)) ?? null;
}

export const queueAdmin = {
  summaries: (): Promise<QueueSummary[]> =>
    Promise.all(
      QUEUE_NAMES.map(async (name) => {
        const queue = queues[name]();
        const [counts, isPaused] = await Promise.all([queue.getJobCounts(...JOB_STATES), queue.isPaused()]);
        return {
          name,
          isPaused,
          counts: Object.fromEntries(JOB_STATES.map((s) => [s, counts[s] ?? 0])) as Record<JobState, number>,
        };
      }),
    ),

  jobs: async (name: QueueName, state: JobState, limit: number, offset: number) => {
    const queue = queues[name]();
    const [listed, counts] = await Promise.all([
      queue.getJobs([state], offset, offset + limit - 1),
      queue.getJobCounts(state),
    ]);
    // A job can finish and be removed between listing and reading it.
    const jobs = listed.filter(Boolean) as Job[];
    const times = state === "delayed" ? await runTimes(name, jobs.map((j) => j.id ?? "")) : null;
    return { items: jobs.map((j) => describeJob(j, times?.get(j.id ?? "") ?? null)), total: counts[state] ?? 0 };
  },

  /** The next three return false when the job is gone. */
  retry: async (name: QueueName, id: string): Promise<boolean> => {
    const job = await requireJob(name, id);
    if (!job) return false;
    await job.retry("failed");
    return true;
  },

  /** Runs a delayed job (a retry that is waiting its turn) now. */
  promote: async (name: QueueName, id: string): Promise<boolean> => {
    const job = await requireJob(name, id);
    if (!job) return false;
    await job.promote();
    return true;
  },

  remove: async (name: QueueName, id: string): Promise<boolean> => {
    const job = await requireJob(name, id);
    if (!job) return false;
    await job.remove();
    return true;
  },

  /** Puts every failed job back in the queue. Returns how many there were. */
  retryFailed: async (name: QueueName): Promise<number> => {
    const queue = queues[name]();
    const { failed = 0 } = await queue.getJobCounts("failed");
    if (failed > 0) await queue.retryJobs({ state: "failed" });
    return failed;
  },

  setPaused: async (name: QueueName, paused: boolean): Promise<void> => {
    const queue = queues[name]();
    await (paused ? queue.pause() : queue.resume());
  },
};
