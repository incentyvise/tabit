import cron, { type ScheduledTask } from "node-cron";
import { createPool } from "db";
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
  getBackgroundMode,
  setBackgroundJobRunner,
  setBackgroundStatusProvider,
  type BackgroundJobStatus,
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
 * Lock connections come from their own small pool: a lock is held on one
 * connection for the whole job, and that must not take connections away from
 * API requests on the shared `db` pool.
 */
let lockPool: ReturnType<typeof createPool> | null = null;
function getLockPool() {
  lockPool ??= createPool({ max: 3 });
  return lockPool;
}

/**
 * Runs `fn` only if no other process holds the job's advisory lock, so a
 * second api instance (or an overlapping deploy) never runs the same tick
 * twice. Returns false when skipped.
 */
async function withJobLock(key: number, fn: () => Promise<void>): Promise<boolean> {
  const client = await getLockPool().connect();
  // A connection that errored mid-job may be broken: destroy it instead of
  // returning it to the pool.
  let broken: Error | undefined;
  try {
    const { rows } = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [key],
    );
    if (!rows[0]?.locked) return false;
    try {
      await fn();
    } finally {
      // Never let a failed unlock hide the job's own error. If the session is
      // gone, Postgres has already dropped its locks.
      await client.query("SELECT pg_advisory_unlock($1)", [key]).catch((e: unknown) => {
        broken = e instanceof Error ? e : new Error(String(e));
        log("warn", "Advisory unlock failed", { key, error: broken.message });
      });
    }
    return true;
  } catch (e) {
    broken ??= e instanceof Error ? e : new Error(String(e));
    throw e;
  } finally {
    client.release(broken);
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

/** Spans from background work carry this, so they can be told apart from request spans. */
const COMPONENT = { component: "background" } as const;

/** Last-run state per scheduled job, for `/health` and the admin System page. */
const jobStatus = new Map<string, BackgroundJobStatus>();

/** The work of each scheduled job. Resolves to false when another process holds its lock. */
const jobRuns = new Map<string, () => Promise<boolean>>();

function registerJob(name: string, schedule: string, run: () => Promise<boolean>): void {
  jobStatus.set(name, { name, schedule, lastRunAt: null, lastOkAt: null, lastError: null, lastErrorAt: null });
  jobRuns.set(name, run);
}

/** Runs a registered job and records the outcome. Rethrows so callers still log or alert. */
async function runJob(name: string): Promise<boolean> {
  const run = jobRuns.get(name);
  if (!run) throw new Error(`Unknown job: ${name}`);
  const s = jobStatus.get(name);
  const at = Date.now();
  if (s) s.lastRunAt = at;
  try {
    const ran = await run();
    if (s) {
      s.lastOkAt = Date.now();
      s.lastError = null;
    }
    return ran;
  } catch (e) {
    if (s) {
      s.lastError = String(e);
      s.lastErrorAt = Date.now();
    }
    throw e;
  }
}

type Supervised = { name: string; isRunning: () => boolean; stop: () => Promise<void> };

/** The part of a BullMQ worker the supervisor uses. */
type StartableWorker = {
  waitUntilReady(): Promise<void>;
  run(): Promise<void>;
  close(): Promise<void>;
  isRunning(): boolean;
};

/**
 * Starts a queue consumer once its connection is ready, retrying with backoff
 * (1s doubling to 30s) by building a fresh worker each time. BullMQ caches a
 * failed first connect, so a worker that autoran on one would spin until the
 * process ran out of memory (see `pgWorker`).
 */
function superviseWorker(name: string, create: () => StartableWorker): Supervised {
  let current: StartableWorker | null = null;
  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let wake: (() => void) | undefined;

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      wake = resolve;
      retryTimer = setTimeout(resolve, ms);
    });

  void (async () => {
    let delay = 1000;
    while (!stopped) {
      const worker = create();
      try {
        await worker.waitUntilReady();
      } catch (e) {
        log("error", "Queue consumer could not connect, retrying", { queue: name, retryInMs: delay, error: String(e) });
        await worker.close().catch(() => {});
        await sleep(delay);
        delay = Math.min(delay * 2, 30_000);
        continue;
      }
      if (stopped) {
        await worker.close().catch(() => {});
        return;
      }
      current = worker;
      worker.run().catch((e: unknown) => log("error", "Queue consumer stopped", { queue: name, error: String(e) }));
      return;
    }
  })();

  return {
    name,
    isRunning: () => current?.isRunning() ?? false,
    stop: async () => {
      stopped = true;
      clearTimeout(retryTimer);
      wake?.();
      await current?.close();
    },
  };
}

/**
 * Queue consumers, the webhook sweep and the crons. Runs inside the api
 * process. Returns a stop function for graceful shutdown.
 *
 * `BACKGROUND_JOBS` controls what runs: unset or `all` runs everything,
 * `queues` runs only the consumers (local dev on the shared database, so a
 * dev api doesn't post recurring expenses), `off` runs nothing.
 */
export function startBackground(): () => Promise<void> {
  const mode = getBackgroundMode();
  if (mode === "off") {
    log("info", "Background jobs off (BACKGROUND_JOBS=off)");
    setBackgroundStatusProvider(null);
    return async () => {};
  }

  const createNotifications = () => createNotificationsWorker(async (job) => {
    const { userId, payload, forcePush, skipPush, traceContext } =
      job.data as NotificationJobData;

    await runWithTraceContext(traceContext, async () =>
      withSpan(
        "notification.deliver",
        {
          ...COMPONENT,
          "notification.type": payload.type,
          "enduser.id": userId,
          "job.id": String(job.id ?? ""),
        },
        async () => {
          log("debug", "Processing notification job", { userId, type: payload.type, jobId: job.id });
          const start = Date.now();
          await deliverNotification(userId, payload, forcePush, skipPush);
          const durationMs = Date.now() - start;
          if (durationMs >= SLOW_RPC_MS) {
            log("warn", "Slow notification job", { userId, type: payload.type, jobId: job.id, durationMs });
          }
        },
      ),
    );
  });

  const createFanout = () => createWebhookFanoutWorker(async (job) => {
    await withSpan("webhook.fanout", { ...COMPONENT, "job.id": String(job.id ?? ""), "tab.id": job.data.tabId }, async () => {
      const r = await webhookService.fanout(job.data);
      log("debug", "Webhook fan-out", { tabId: job.data.tabId, seq: job.data.seq, ...r });
    });
  });

  const createDelivery = () => {
    const worker = createWebhookDeliveryWorker(async (job) => {
      await webhookService.deliver(job.data, {
        attemptsMade: job.attemptsMade,
        maxAttempts: job.opts.attempts,
      });
    });
    worker.on("failed", (job, e) => {
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
        log("warn", "Webhook delivery gave up", {
          subscriptionId: job.data.subscriptionId,
          eventId: job.data.eventId,
          error: e.message,
        });
      }
    });
    return worker;
  };

  const workers = [
    superviseWorker("notifications", createNotifications),
    superviseWorker("webhook-fanout", createFanout),
    superviseWorker("webhook-delivery", createDelivery),
  ];

  let sweepTimer: ReturnType<typeof setInterval> | undefined;
  const tasks: ScheduledTask[] = [];

  if (mode === "all") {
    // Guards against a crash between commit and enqueue.
    registerJob("webhook-sweep", "every 10s", () =>
      withJobLock(LOCK_KEYS.webhookSweep, async () => {
        await webhookService.sweep();
      }),
    );
    let sweeping = false;
    sweepTimer = setInterval(() => {
      if (sweeping) return;
      sweeping = true;
      void runJob("webhook-sweep")
        .catch((e) => log("error", "Webhook sweep failed", { error: String(e) }))
        .finally(() => {
          sweeping = false;
        });
    }, 10_000);
    sweepTimer.unref();

    registerJob("webhook-prune", "17 3 * * *", () =>
      withSpan("cron.webhook_prune", { ...COMPONENT, "cron.schedule": "17 3 * * *" }, () =>
        withJobLock(LOCK_KEYS.webhookPrune, async () => {
          const r = await webhookService.prune();
          const notifiedMarks = await pruneWebhookNotified();
          log("info", "Pruned change log and webhook deliveries", { ...r, notifiedMarks });
        }),
      ),
    );
    tasks.push(
      cron.schedule("17 3 * * *", () => {
        void runJob("webhook-prune").catch((e) => alert(`webhook prune failed: ${String(e)}`));
      }),
    );

    // Expired rate-limit counters and sweeper hints (rows expire after 10 minutes to a day).
    registerJob("kv-prune", "*/10 * * * *", () =>
      withJobLock(LOCK_KEYS.kvPrune, async () => {
        await pruneExpiredKv();
      }),
    );
    tasks.push(
      cron.schedule("*/10 * * * *", () => {
        void runJob("kv-prune").catch((e) => log("warn", "Rate-limit prune failed", { error: String(e) }));
      }),
    );

    registerJob("fx-warm", "0 16 * * * (Europe/Berlin)", () =>
      withSpan("cron.fx_warm", { ...COMPONENT, "cron.schedule": "0 16 * * *" }, () =>
        withJobLock(LOCK_KEYS.fxWarm, () => warmLatestRatesForBases(["EUR", "USD"])),
      ),
    );
    tasks.push(
      cron.schedule(
        "0 16 * * *",
        () => {
          void runJob("fx-warm").catch((e) => alert(`FX warm cron failed: ${String(e)}`));
        },
        { timezone: "Europe/Berlin" },
      ),
    );

    registerJob("recurring-tick", "*/15 * * * *", () =>
      withSpan("cron.recurring_expense_tick", { ...COMPONENT, "cron.schedule": "*/15 * * * *" }, async () => {
        const ran = await withJobLock(LOCK_KEYS.recurringTick, () => recurringExpenseService.runTick());
        if (!ran) log("info", "Recurring expense tick skipped: another process holds the lock");
        return ran;
      }),
    );
    tasks.push(
      cron.schedule("*/15 * * * *", () => {
        void runJob("recurring-tick").catch((e) => alert(`recurringExpenseService.runTick failed: ${String(e)}`));
      }),
    );

    // Lets the admin console run a job without waiting for its time.
    setBackgroundJobRunner(async (name) => {
      if (!jobRuns.has(name)) return "unavailable";
      return (await runJob(name)) ? "done" : "busy";
    });

    void warmLatestRatesForBases(["EUR", "USD"]).catch((e) => {
      log("error", "Startup FX warm failed", { error: String(e) });
    });
  }

  setBackgroundStatusProvider(() => {
    const workerStates = workers.map((w) => ({ name: w.name, running: w.isRunning() }));
    const jobs = [...jobStatus.values()].map((j) => ({ ...j }));
    return {
      mode,
      ok: workerStates.every((w) => w.running) && jobs.every((j) => j.lastError === null),
      workers: workerStates,
      jobs,
    };
  });

  log("info", "Background jobs started", { mode });

  return async () => {
    if (sweepTimer) clearInterval(sweepTimer);
    for (const t of tasks) await t.stop();
    await Promise.allSettled(workers.map((w) => w.stop()));
    setBackgroundStatusProvider(null);
    setBackgroundJobRunner(null);
    if (lockPool) {
      const p = lockPool;
      lockPool = null;
      await p.end().catch(() => {});
    }
  };
}
