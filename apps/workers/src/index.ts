import "./instrumentation.js";
import { createServer as createHttpServer, type Server } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cron from "node-cron";
import { Server as SocketIOServer } from "socket.io";
import { auth } from "auth";
import {
  warmLatestRatesForBases,
  recurringExpenseService,
  webhookService,
  registerWebhookFanoutListener,
} from "services";
import {
  createNotificationsWorker,
  createWebhookDeliveryWorker,
  createWebhookFanoutWorker,
  type NotificationJobData,
} from "queue";
import type { NotificationPayload } from "models";
import { sendDiscordWebhook, resolveCorsOrigins } from "shared";
import {
  log as otelLog,
  runWithTraceContext,
  SLOW_RPC_MS,
  withSpan,
} from "otel";
import { sendPushNotifications } from "./push-delivery.js";

const LOG_PREFIX = "[workers]";

function log(
  level: "debug" | "info" | "warn" | "error",
  msg: string,
  data?: Record<string, unknown>,
) {
  otelLog(level, `${LOG_PREFIX} ${msg}`, data);
}

const corsOrigins = resolveCorsOrigins();

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const certDir = path.resolve(moduleDir, "../../../certs");
const certPath = path.join(certDir, "cert.pem");
const keyPath = path.join(certDir, "key.pem");
const tls =
  fs.existsSync(certPath) && fs.existsSync(keyPath)
    ? {
        cert: fs.readFileSync(certPath),
        key: fs.readFileSync(keyPath),
      }
    : null;

const httpServer: Server = tls
  ? createHttpsServer(tls)
  : createHttpServer();

const io = new SocketIOServer(httpServer, {
  cors: {
    origin: corsOrigins,
    credentials: true,
  },
});

httpServer.on("request", (req, res) => {
  const pathname = req.url?.split("?")[0] ?? "";
  if (pathname.startsWith("/socket.io")) return;

  if (pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Tab workers");
});

io.use(async (socket, next) => {
  try {
    const cookie = socket.handshake.headers.cookie;
    const headers = new Headers();
    if (cookie) headers.set("cookie", cookie);
    const session = await auth.api.getSession({ headers });
    if (!session?.user) {
      log("warn", "Socket.IO auth rejected", {
        hasCookie: Boolean(cookie),
        socketId: socket.id,
      });
      return next(new Error("Unauthorized"));
    }
    socket.data.userId = session.user.id;
    next();
  } catch (err) {
    next(err instanceof Error ? err : new Error(String(err)));
  }
});

io.on("connection", (socket) => {
  const userId = socket.data.userId as string;
  void socket.join(`user:${userId}`);
  log("debug", "Socket.IO client connected", { userId, socketId: socket.id });

  socket.on("disconnect", () => {
    log("debug", "Socket.IO client disconnected", {
      userId,
      socketId: socket.id,
    });
  });
});

async function deliverNotification(
  userId: string,
  payload: NotificationPayload,
  forcePush?: boolean,
  skipPush?: boolean,
): Promise<void> {
  io.to(`user:${userId}`).emit("notification", payload);

  if (skipPush && !forcePush) return;

  const { removedEndpoints } = await sendPushNotifications(
    userId,
    payload,
    { forcePush },
  );

  if (removedEndpoints.length > 0) {
    io.to(`user:${userId}`).emit("notification", {
      type: "push_resubscription_required",
      // So that only the device it happened to subscribes again.
      endpoints: removedEndpoints,
    });
  }
}

createNotificationsWorker(async (job) => {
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
        log("debug", "Processing notification job", {
          userId,
          type: payload.type,
          jobId: job.id,
        });
        await deliverNotification(userId, payload, forcePush, skipPush);
        const durationMs = Date.now() - start;
        if (durationMs >= SLOW_RPC_MS) {
          log("warn", "Slow notification job", {
            userId,
            type: payload.type,
            jobId: job.id,
            durationMs,
          });
        } else {
          log("debug", "Notification job completed", {
            userId,
            type: payload.type,
            jobId: job.id,
            durationMs,
          });
        }
      },
    ),
  );
});

// Webhooks: recurring postings write ledger rows from this process too.
registerWebhookFanoutListener();

createWebhookFanoutWorker(async (job) => {
  await withSpan("webhook.fanout", { "job.id": String(job.id ?? ""), "tab.id": job.data.tabId }, async () => {
    const r = await webhookService.fanout(job.data);
    log("debug", "Webhook fan-out", { tabId: job.data.tabId, seq: job.data.seq, ...r });
  });
});

const webhookDeliveryWorker = createWebhookDeliveryWorker(async (job) => {
  await webhookService.deliver(job.data, {
    attemptsMade: job.attemptsMade,
    maxAttempts: job.opts.attempts,
  });
});
webhookDeliveryWorker.on("failed", (job, e) => {
  if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
    log("warn", "Webhook delivery gave up", {
      subscriptionId: job.data.subscriptionId,
      eventId: job.data.eventId,
      error: e.message,
    });
  }
});

// Guards against a crash between commit and enqueue.
setInterval(() => {
  void webhookService.sweep().catch((e) => {
    log("error", "Webhook sweep failed", { error: String(e) });
  });
}, 10_000).unref();

cron.schedule("17 3 * * *", () => {
  void withSpan("cron.webhook_prune", { "cron.schedule": "17 3 * * *" }, async () => {
    const r = await webhookService.prune();
    log("info", "Pruned change log and webhook deliveries", r);
  }).catch((e) => {
    const msg = `webhook prune failed: ${String(e)}`;
    log("error", msg);
    sendDiscordWebhook(msg);
  });
});

cron.schedule(
  "0 16 * * *",
  () => {
    void withSpan("cron.fx_warm", { "cron.schedule": "0 16 * * *" }, async () => {
      await warmLatestRatesForBases(["EUR", "USD"]);
    }).catch((e) => {
      const msg = `FX warm cron failed: ${String(e)}`;
      log("error", msg);
      sendDiscordWebhook(msg);
    });
  },
  { timezone: "Europe/Berlin" },
);

cron.schedule("*/15 * * * *", () => {
  void withSpan("cron.recurring_expense_tick", { "cron.schedule": "*/15 * * * *" }, async () => {
    await recurringExpenseService.runTick();
  }).catch((e) => {
    const msg = `recurringExpenseService.runTick failed: ${String(e)}`;
    log("error", msg);
    sendDiscordWebhook(msg);
  });
});

const port = Number(process.env.PORT ?? 3002);
httpServer.listen(port, () => {
  log("info", `Workers listening on port ${port}`, {
    tls: tls ? "https" : "http",
  });
  void warmLatestRatesForBases(["EUR", "USD"]).catch((e) => {
    log("error", "Startup FX warm failed", { error: String(e) });
  });
});
