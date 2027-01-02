import type { Processor } from "bullmq";
import { pgQueue, pgWorker, type PgQueue, type PgWorker } from "./backend.js";
import type { NotificationPayload } from "models";
import { injectTraceContext } from "otel";
import { sendDiscordWebhook } from "shared";
import { getQueueConnection } from "./connection.js";

export const NOTIFICATIONS_QUEUE_NAME = "notifications";

export type NotificationJobData = {
  userId: string;
  payload: NotificationPayload;
  forcePush?: boolean;
  /** Deliver over realtime only (no web push). */
  skipPush?: boolean;
  traceContext?: Record<string, string>;
};

let notificationsQueue: PgQueue<NotificationJobData> | null = null;

export function getNotificationsQueue(): PgQueue<NotificationJobData> {
  if (!notificationsQueue) {
    notificationsQueue = pgQueue<NotificationJobData>(
      NOTIFICATIONS_QUEUE_NAME,
      {
        connection: getQueueConnection(),
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: 1000,
          removeOnFail: 5000,
        },
      });
  }
  return notificationsQueue;
}

export async function enqueueNotification(
  userId: string,
  payload: NotificationPayload,
  options?: { forcePush?: boolean; skipPush?: boolean },
): Promise<void> {
  const queue = getNotificationsQueue();
  const traceContext: Record<string, string> = {};
  injectTraceContext(traceContext);
  await queue.add("deliver", {
    userId,
    payload,
    forcePush: options?.forcePush,
    ...(options?.skipPush ? { skipPush: true } : {}),
    ...(Object.keys(traceContext).length > 0 ? { traceContext } : {}),
  });
}

/**
 * Queues many notifications at once, each after its own delay. While a job with
 * the same id is known, adding it again does nothing.
 */
export async function enqueueNotifications(
  jobs: Array<{ jobId: string; userId: string; payload: NotificationPayload; delay: number }>,
): Promise<void> {
  const CHUNK = 500;
  for (let i = 0; i < jobs.length; i += CHUNK) {
    await getNotificationsQueue().addBulk(
      jobs.slice(i, i + CHUNK).map(({ jobId, userId, payload, delay }) => ({
        name: "deliver",
        data: { userId, payload },
        opts: { jobId, delay },
      })),
    );
  }
}

export type NotificationDeliverProcessor = Processor<NotificationJobData>;

export function createNotificationsWorker(
  processor: NotificationDeliverProcessor,
): PgWorker<NotificationJobData> {
  const worker = pgWorker<NotificationJobData>(
    NOTIFICATIONS_QUEUE_NAME,
    processor,
    {
      connection: getQueueConnection(),
      concurrency: 10,
    });

  worker.on("failed", (job, err) => {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 3)) return;
    sendDiscordWebhook(
      `[background] Notification job failed after retries: userId=${job.data.userId} type=${job.data.payload.type} error=${String(err)}`,
    );
  });

  return worker;
}
