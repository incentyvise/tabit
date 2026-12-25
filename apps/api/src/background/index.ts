import cron, { type ScheduledTask } from "node-cron";
import { db } from "db";
import {
  warmLatestRatesForBases,
  recurringExpenseService,
  webhookService,
} from "services";
import {
  createNotificationsWorker,
  createWebhookDeliveryWorker,
  createWebhookFanoutWorker,
  publishRealtime,
  pruneExpiredKv,
  pruneWebhookNotified,
  type NotificationJobData,
} from "queue";
import type { NotificationPayload } from "models";
import { sendDiscordWebhook } from "shared";
import {
  log as otelLog,
  runWithTraceContext,
  SLOW_RPC_MS,
  withSpan,
} from "otel";
import { sendPushNotifications } from "./push-delivery.js";

const LOG_PREFIX = "[background]";

function log(
  level: "debug" | "info" | "warn" | "error",
  msg: string,
  data?: Record<string, unknown>,
) {
  otelLog(level, `${LOG_PREFIX} ${msg}`, data);
}

/** Advisory lock keys, one per scheduled job. Arbitrary, but must never change or collide. */
const LOCK_KEYS = {
  recurringTick: 7_310_001,
  webhookPrune: 7_310_002,
  kvPrune: 7_310_003,
  fxWarm: 7_310_004,
  webhookSweep: 7_310_005,
} as const;

/**
 * Runs `fn` only if no other process holds the job's advisory lock, so a
 * second api instance (or an overlapping deploy) never runs the same tick
 * twice. Returns false when skipped.
 */
async function withJobLock(key: number, fn: () => Promise<void>): Promise<boolean> {
  const client = await db.$client.connect();
  try {
    const { rows } = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [key],
    );
    if (!rows[0]?.locked) return false;
    try {
      await fn();
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [key]);
    }
    return true;
  } finally {
    client.release();
  }
}

/** Realtime is best effort (clients refetch on reconnect): never fail or retry a job over it. */
async function sendRealtime(userId: string, payload: Parameters<typeof publishRealtime>[1]): Promise<void> {
  try {
    await publishRealtime(userId, payload);
  } catch (err) {
    log("warn", "Realtime publish failed", { userId, type: payload.type, error: String(err) });
  }
}

async function deliverNotification(
  userId: string,
  payload: NotificationPayload,
  forcePush?: boolean,
  skipPush?: boolean,
): Promise<void> {
  await sendRealtime(userId, payload);

  if (skipPush && !forcePush) return;

  const { removedEndpoints } = await sendPushNotifications(
    userId,
    payload,
    { forcePush },
  );

  if (removedEndpoints.length > 0) {
    await sendRealtime(userId, {
      type: "push_resubscription_required",
      // So that only the device it happened to subscribes again.
      endpoints: removedEndpoints,
    });
  }
}

function alert(msg: string) {
  log("error", msg);
  sendDiscordWebhook(msg);
}

/**
 * Queue consumers, the webhook sweep and the crons. Runs inside the api
 * process. Returns a stop function for graceful shutdown.
 */
export function startBackground(): () => Promise<void> {
  const notificationsWorker = createNotificationsWorker(async (job) => {
    const { userId, payload, forcePush, skipPush, traceContext } =
      job.data as NotificationJobData;

    await runWithTraceContext(traceContext, async () =>
      withSpan(
        "notification.deliver",
        {
          "notification.type": payload.type,
          "enduser.id": userId,
          "job.id": String(job.id ?? ""),
        },
        async () => {
          const start = Date.now();
          await deliverNotification(userId, payload, forcePush, skipPush);
          const durationMs = Date.now() - start;
          log(durationMs >= SLOW_RPC_MS ? "warn" : "debug", "Notification job completed", {
            userId,
            type: payload.type,
            jobId: job.id,
            durationMs,
          });
        },
      ),
    );
  });

  const fanoutWorker = createWebhookFanoutWorker(async (job) => {
    await withSpan("webhook.fanout", { "job.id": String(job.id ?? ""), "tab.id": job.data.tabId }, async () => {
      const r = await webhookService.fanout(job.data);
      log("debug", "Webhook fan-out", { tabId: job.data.tabId, seq: job.data.seq, ...r });
    });
  });

  const deliveryWorker = createWebhookDeliveryWorker(async (job) => {
    await webhookService.deliver(job.data, {
      attemptsMade: job.attemptsMade,
      maxAttempts: job.opts.attempts,
    });
  });
  deliveryWorker.on("failed", (job, e) => {
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      log("warn", "Webhook delivery gave up", {
        subscriptionId: job.data.subscriptionId,
        eventId: job.data.eventId,
        error: e.message,
      });
    }
  });

  // Guards against a crash between commit and enqueue.
  let sweeping = false;
  const sweepTimer = setInterval(() => {
    if (sweeping) return;
    sweeping = true;
    void withJobLock(LOCK_KEYS.webhookSweep, async () => {
      await webhookService.sweep();
    })
      .catch((e) => log("error", "Webhook sweep failed", { error: String(e) }))
      .finally(() => {
        sweeping = false;
      });
  }, 10_000);
  sweepTimer.unref();

  const tasks: ScheduledTask[] = [];

  tasks.push(
    cron.schedule("17 3 * * *", () => {
      void withSpan("cron.webhook_prune", { "cron.schedule": "17 3 * * *" }, () =>
        withJobLock(LOCK_KEYS.webhookPrune, async () => {
          const r = await webhookService.prune();
          const notifiedMarks = await pruneWebhookNotified();
          log("info", "Pruned change log and webhook deliveries", { ...r, notifiedMarks });
        }),
      ).catch((e) => alert(`webhook prune failed: ${String(e)}`));
    }),
  );

  // Expired rate-limit counters and sweeper hints (rows expire after 10 minutes to a day).
  tasks.push(
    cron.schedule("*/10 * * * *", () => {
      void withJobLock(LOCK_KEYS.kvPrune, async () => {
        await pruneExpiredKv();
      }).catch((e) => log("warn", "Rate-limit prune failed", { error: String(e) }));
    }),
  );

  tasks.push(
    cron.schedule(
      "0 16 * * *",
      () => {
        void withSpan("cron.fx_warm", { "cron.schedule": "0 16 * * *" }, () =>
          withJobLock(LOCK_KEYS.fxWarm, () => warmLatestRatesForBases(["EUR", "USD"])),
        ).catch((e) => alert(`FX warm cron failed: ${String(e)}`));
      },
      { timezone: "Europe/Berlin" },
    ),
  );

  tasks.push(
    cron.schedule("*/15 * * * *", () => {
      void withSpan("cron.recurring_expense_tick", { "cron.schedule": "*/15 * * * *" }, async () => {
        const ran = await withJobLock(LOCK_KEYS.recurringTick, () => recurringExpenseService.runTick());
        if (!ran) log("info", "Recurring expense tick skipped: another process holds the lock");
      }).catch((e) => alert(`recurringExpenseService.runTick failed: ${String(e)}`));
    }),
  );

  void warmLatestRatesForBases(["EUR", "USD"]).catch((e) => {
    log("error", "Startup FX warm failed", { error: String(e) });
  });

  log("info", "Background jobs started");

  return async () => {
    clearInterval(sweepTimer);
    for (const t of tasks) await t.stop();
    await Promise.allSettled([
      notificationsWorker.close(),
      fanoutWorker.close(),
      deliveryWorker.close(),
    ]);
  };
}
