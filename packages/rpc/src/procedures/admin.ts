import { z } from "zod";
import { ORPCError } from "@orpc/server";
import { auth, isAllowlistedAdmin, isMcpEnabled, sendsEmail } from "auth";
import { admin as adminData, oauthApp } from "data";
import { announcementWordsSchema } from "models";
import { announcementService, userService, webhookService } from "services";
import {
  cancelWebhookDeliveries,
  getBackgroundMode,
  getBackgroundStatus,
  getKvPool,
  getNotificationsQueue,
  JOB_STATES,
  QUEUE_NAMES,
  queueAdmin,
  runBackgroundJob,
} from "queue";
import { base } from "../auth-middleware.js";
import { unwrap } from "../utils.js";

const API_STARTED_AT = new Date();

/**
 * Admin = Better Auth role "admin" AND email in ADMIN_EMAILS. Allowlisted users are promoted on first use;
 * role=admin users no longer on the allowlist are demoted. Impersonation sessions never pass.
 */
const requireAdmin = base.middleware(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.headers });
  if (!session?.user) {
    throw new ORPCError("UNAUTHORIZED", { message: "Unauthorized" });
  }
  if (session.session.impersonatedBy) {
    throw new ORPCError("FORBIDDEN", { message: "Stop impersonating to use the admin console" });
  }
  const allowlisted = isAllowlistedAdmin(session.user.email);
  if (!allowlisted) {
    if (session.user.role === "admin") await adminData.users.setRole(session.user.id, "user");
    throw new ORPCError("FORBIDDEN", { message: "Admin access required" });
  }
  if (session.user.role !== "admin") {
    await adminData.users.setRole(session.user.id, "admin");
  }
  const { id, email, name } = session.user;
  return next({ context: { ...context, userId: id, admin: { id, email, name } } });
});

const adminProc = base.use(requireAdmin);

type AdminContext = { admin: { id: string; email: string } };
type LogEntry = Omit<Parameters<typeof adminData.log.record>[0], "adminUserId" | "adminEmail">;

/** Every change made through the console ends up in the admin log. */
const record = (context: AdminContext, entry: LogEntry) =>
  adminData.log.record({ adminUserId: context.admin.id, adminEmail: context.admin.email, ...entry });

const notFound = (what: string) => new ORPCError("NOT_FOUND", { message: `${what} not found` });

const pageInput = {
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
};
const search = z.string().trim().max(200).optional();
const dir = z.enum(["asc", "desc"]).optional();
const range = { from: z.coerce.date().optional(), to: z.coerce.date().optional() };
const days = z.number().int().min(1).max(365).default(30);
const queueName = z.enum(QUEUE_NAMES);
const jobInput = z.object({ queue: queueName, jobId: z.string() });

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** The queues live in their own schema, so they can be down while the rest works. */
const queueSummaries = () =>
  withTimeout(queueAdmin.summaries(), 5000, "Queues").then(
    (queues) => ({ queues, error: null }),
    (err: unknown) => ({ queues: [], error: String(err) }),
  );

/** A warm-up that is a day and a half old means the daily one didn't run. */
const FX_STALE_MS = 36 * 60 * 60 * 1000;

type AttentionItem = {
  id: string;
  severity: "error" | "warning";
  title: string;
  detail: string;
  /** Page of the console that deals with it. */
  to: "/queue" | "/recurring" | "/webhooks" | "/system" | "/ai";
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function attentionItems(
  db: Awaited<ReturnType<typeof adminData.growth.overview>>["attention"],
  jobs: Awaited<ReturnType<typeof queueSummaries>>,
): AttentionItem[] {
  const items: AttentionItem[] = [];
  const add = (item: AttentionItem) => items.push(item);
  const background = getBackgroundStatus();

  if (jobs.error) {
    add({ id: "queues", severity: "error", title: "The job queues don’t answer", detail: jobs.error, to: "/system" });
  }
  for (const w of background.workers.filter((w) => !w.running)) {
    add({ id: `worker-${w.name}`, severity: "error", title: `The ${w.name} worker has stopped`, detail: "Its jobs are piling up.", to: "/system" });
  }
  for (const j of background.jobs.filter((j) => j.lastError)) {
    add({ id: `job-${j.name}`, severity: "error", title: `${j.name} failed on its last run`, detail: j.lastError!, to: "/system" });
  }
  for (const q of jobs.queues) {
    if (q.isPaused) {
      add({ id: `paused-${q.name}`, severity: "warning", title: `The ${q.name} queue is paused`, detail: `${plural(q.counts.waiting, "job")} waiting`, to: "/queue" });
    }
    if (q.counts.failed > 0) {
      add({ id: `failed-${q.name}`, severity: "warning", title: `${plural(q.counts.failed, "failed job")} in ${q.name}`, detail: "Out of retries.", to: "/queue" });
    }
  }
  if (db.rulesNeedFix > 0) {
    add({ id: "rules-fix", severity: "warning", title: `${plural(db.rulesNeedFix, "repeating expense")} paused, needing a fix`, detail: "Their owner has to change the people or the split.", to: "/recurring" });
  }
  if (db.rulesOverdue > 0) {
    add({ id: "rules-overdue", severity: "error", title: `${plural(db.rulesOverdue, "repeating expense")} overdue`, detail: "Due more than a day ago and not posted yet.", to: "/recurring" });
  }
  if (db.webhooksFailing > 0) {
    add({ id: "webhooks", severity: "warning", title: `${plural(db.webhooksFailing, "webhook")} failing`, detail: "The latest delivery didn’t get through.", to: "/webhooks" });
  }
  if (db.webhooksDisabled > 0) {
    add({ id: "webhooks-off", severity: "warning", title: `${plural(db.webhooksDisabled, "webhook")} turned off this week`, detail: "After failing for too long, or by an admin.", to: "/webhooks" });
  }
  if (db.aiCalls1d >= 5 && db.aiErrors1d / db.aiCalls1d >= 0.2) {
    add({ id: "ai", severity: "warning", title: `${Math.round((db.aiErrors1d / db.aiCalls1d) * 100)}% of AI calls failed today`, detail: `${db.aiErrors1d} of ${db.aiCalls1d}`, to: "/ai" });
  }
  if (getBackgroundMode() === "all" && (!db.fxFetchedAt || Date.now() - db.fxFetchedAt.getTime() > FX_STALE_MS)) {
    add({ id: "fx", severity: "warning", title: "Exchange rates are out of date", detail: "The daily update didn’t bring new ones.", to: "/recurring" });
  }
  return items.sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error"));
}

export const adminProcedures = {
  me: adminProc.handler(({ context }) => context.admin),

  overview: adminProc.input(z.object({ days })).handler(async ({ input }) => {
    const [{ attention, ...data }, jobs] = await Promise.all([
      adminData.growth.overview(input.days),
      queueSummaries(),
    ]);
    return { ...data, attention: attentionItems(attention, jobs) };
  }),

  timeseries: adminProc
    .input(z.object({ days: z.number().int().min(7).max(365).default(30) }))
    .handler(({ input }) => adminData.growth.timeseries(input.days)),

  growth: {
    funnel: adminProc
      .input(z.object({ days: z.number().int().min(1).max(365).nullable().default(null) }))
      .handler(({ input }) => adminData.growth.funnel(input.days)),
    retention: adminProc
      .input(z.object({ weeks: z.number().int().min(2).max(26).default(8) }))
      .handler(({ input }) => adminData.growth.retention(input.weeks)),
    breakdowns: adminProc.input(z.object({ days })).handler(({ input }) => adminData.growth.breakdowns(input.days)),
  },

  search: adminProc
    .input(z.object({ q: z.string().trim().min(2).max(200) }))
    .handler(({ input }) => adminData.search(input.q)),

  currencies: adminProc.handler(() => adminData.ledger.currencies()),

  users: {
    list: adminProc
      .input(
        z.object({
          search,
          filter: z
            .enum(["all", "admins", "banned", "unfinished", "active7d", "inactive30d", "noTabs", "push"])
            .default("all"),
          sort: z.enum(["createdAt", "lastSeenAt", "expenseCount", "tabCount", "name"]).default("createdAt"),
          dir,
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.users.list(input)),

    get: adminProc.input(z.object({ userId: z.string() })).handler(async ({ input }) => {
      const data = await adminData.users.get(input.userId);
      if (!data) throw notFound("User");
      const isAdmin = isAllowlistedAdmin(data.user.email);
      // Heal stale roles so Better Auth's own admin checks (e.g. impersonation) match the allowlist.
      if (!isAdmin && data.user.role === "admin") {
        await adminData.users.setRole(data.user.id, "user");
        data.user.role = "user";
      }
      return { ...data, isAdmin };
    }),

    updateProfile: adminProc
      .input(
        z.object({
          userId: z.string(),
          name: z.string().nullable().optional(),
          username: z.string().optional(),
          defaultCurrency: z.string().nullable().optional(),
          timezone: z.string().nullable().optional(),
        }),
      )
      .handler(async ({ context, input }) => {
        const { userId, username, ...profile } = input;
        const before = (await adminData.users.get(userId))?.user;
        if (!before) throw notFound("User");
        const renamed = username !== undefined && username.trim().toLowerCase() !== before.username;
        unwrap(await userService.updateProfile(userId, { ...profile, ...(renamed && { username }) }));
        const after = (await adminData.users.get(userId))!.user;
        const changes = Object.fromEntries(
          (["name", "username", "defaultCurrency", "timezone"] as const)
            .filter((k) => before[k] !== after[k])
            .map((k) => [k, { from: before[k], to: after[k] }]),
        );
        if (Object.keys(changes).length > 0) {
          await record(context, {
            action: "edit_profile",
            targetType: "user",
            targetId: userId,
            targetLabel: after.email,
            details: { changes },
          });
        }
        return { changed: Object.keys(changes) };
      }),

    revokeSession: adminProc
      .input(z.object({ sessionId: z.string() }))
      .handler(async ({ context, input }) => {
        const row = await adminData.users.sessionToken(input.sessionId);
        if (!row) throw notFound("Session");
        await auth.api.revokeUserSession({
          body: { sessionToken: row.token },
          headers: context.headers,
        });
        await record(context, {
          action: "revoke_session",
          targetType: "user",
          targetId: row.userId,
          targetLabel: await adminData.users.label(row.userId),
        });
        return { ok: true };
      }),

    revokeConnectedApp: adminProc
      .input(z.object({ userId: z.string(), clientId: z.string() }))
      .handler(async ({ context, input }) => {
        await webhookService.onAppDisconnected(input.userId, input.clientId);
        const app = await oauthApp.getClient(input.clientId);
        const revoked = await oauthApp.revokeForUser(input.userId, input.clientId);
        if (!revoked) throw notFound("Connected app");
        await record(context, {
          action: "disconnect_app",
          targetType: "user",
          targetId: input.userId,
          targetLabel: await adminData.users.label(input.userId),
          details: { app: app?.label ?? input.clientId },
        });
        return { ok: true };
      }),

    removePushSubscription: adminProc.input(z.object({ id: z.string() })).handler(async ({ context, input }) => {
      const removed = await adminData.users.removePushSubscription(input.id);
      if (!removed) throw notFound("Device");
      await record(context, {
        action: "remove_push_device",
        targetType: "user",
        targetId: removed.userId,
        targetLabel: await adminData.users.label(removed.userId),
      });
      return { ok: true };
    }),
  },

  notes: {
    add: adminProc
      .input(
        z.object({
          targetType: z.enum(["user", "tab"]),
          targetId: z.string(),
          note: z.string().trim().min(1).max(2000),
        }),
      )
      .handler(async ({ context, input }) => {
        const label =
          input.targetType === "user"
            ? await adminData.users.label(input.targetId)
            : ((await adminData.tabs.get(input.targetId))?.tab.name ?? null);
        if (label === null) throw notFound(input.targetType === "user" ? "User" : "Tab");
        await record(context, {
          action: "note",
          targetType: input.targetType,
          targetId: input.targetId,
          targetLabel: label,
          details: { note: input.note },
        });
        return { ok: true };
      }),

    remove: adminProc.input(z.object({ id: z.string() })).handler(async ({ context, input }) => {
      const note = await adminData.log.deleteNote(input.id);
      if (!note) throw notFound("Note");
      // Whose note it was, but not what it said: removing it has to remove the text.
      await record(context, {
        action: "delete_note",
        targetType: note.targetType ?? undefined,
        targetId: note.targetId ?? undefined,
        targetLabel: note.targetLabel,
        details: { writtenBy: note.adminEmail },
      });
      return { ok: true };
    }),
  },

  tabs: {
    list: adminProc
      .input(
        z.object({
          search,
          type: z.enum(["all", "group", "direct"]).default("all"),
          status: z.enum(["all", "active30d", "quiet90d", "empty", "archived"]).default("all"),
          currency: z.string().optional(),
          sort: z
            .enum(["createdAt", "lastActivityAt", "expenseCount", "volume", "memberCount", "name"])
            .default("createdAt"),
          dir,
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.tabs.list(input)),

    get: adminProc.input(z.object({ tabId: z.string() })).handler(async ({ input }) => {
      const data = await adminData.tabs.get(input.tabId);
      if (!data) throw notFound("Tab");
      return data;
    }),
  },

  expenses: {
    list: adminProc
      .input(
        z.object({
          search,
          tabId: z.string().optional(),
          userId: z.string().optional(),
          currency: z.string().optional(),
          splitType: z.string().optional(),
          via: z.enum(["app", "mcp", "recurring"]).optional(),
          deleted: z.enum(["exclude", "include", "only"]).default("exclude"),
          minAmount: z.number().optional(),
          maxAmount: z.number().optional(),
          sort: z.enum(["createdAt", "expenseDate", "amount"]).default("createdAt"),
          dir,
          ...range,
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.ledger.listExpenses(input)),

    get: adminProc.input(z.object({ expenseId: z.string() })).handler(async ({ input }) => {
      const data = await adminData.ledger.getExpense(input.expenseId);
      if (!data) throw notFound("Expense");
      return data;
    }),
  },

  settlements: adminProc
    .input(
      z.object({
        search,
        tabId: z.string().optional(),
        userId: z.string().optional(),
        currency: z.string().optional(),
        via: z.enum(["app", "mcp"]).optional(),
        sort: z.enum(["createdAt", "settlementDate", "amount"]).default("createdAt"),
        dir,
        ...range,
        ...pageInput,
      }),
    )
    .handler(({ input }) => adminData.ledger.listSettlements(input)),

  invites: {
    list: adminProc
      .input(
        z.object({
          search,
          kind: z.enum(["friend", "tab", "friendLink", "tabLink"]).optional(),
          status: z.enum(["pending", "accepted", "rejected", "open", "expired"]).optional(),
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.invites.list(input)),
    counts: adminProc.handler(() => adminData.invites.counts()),
  },

  audit: {
    list: adminProc
      .input(
        z.object({
          source: z.enum(["expense", "settlement", "tab"]).optional(),
          action: z.string().optional(),
          userId: z.string().optional(),
          tabId: z.string().optional(),
          via: z.enum(["app", "mcp"]).optional(),
          ...range,
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.ledger.audit(input)),

    actions: adminProc.handler(() => adminData.ledger.auditActions()),
  },

  recurring: {
    overview: adminProc.handler(() => adminData.recurring.overview()),
    rules: adminProc
      .input(
        z.object({
          search,
          userId: z.string().optional(),
          tabId: z.string().optional(),
          status: z.enum(["active", "paused_user", "paused_needs_fix", "overdue"]).optional(),
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.recurring.rules(input)),
  },

  apps: {
    list: adminProc
      .input(
        z.object({
          search,
          status: z.enum(["all", "used", "unused", "disabled"]).default("all"),
          sort: z.enum(["users", "writes", "lastUsedAt", "createdAt"]).default("users"),
          dir,
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.apps.list(input)),

    get: adminProc.input(z.object({ clientId: z.string() })).handler(async ({ input }) => {
      const data = await adminData.apps.get(input.clientId);
      if (!data) throw notFound("App");
      return data;
    }),

    setDisabled: adminProc
      .input(z.object({ clientId: z.string(), disabled: z.boolean(), reason: z.string().trim().max(500).optional() }))
      .handler(async ({ context, input }) => {
        const label = await adminData.apps.setDisabled(input.clientId, input.disabled);
        if (label === null) throw notFound("App");
        await record(context, {
          action: input.disabled ? "disable_app" : "enable_app",
          targetType: "app",
          targetId: input.clientId,
          targetLabel: label,
          details: input.reason ? { reason: input.reason } : undefined,
        });
        return { ok: true };
      }),
  },

  announcements: {
    overview: adminProc.handler(() => announcementService.overview()),

    saveDraft: adminProc.input(announcementWordsSchema).handler(async ({ context, input }) => {
      unwrap(await announcementService.saveDraft(input));
      await record(context, {
        action: "draft_announcement",
        targetType: "announcement",
        targetId: input.changeId,
        targetLabel: input.name,
      });
      return { ok: true };
    }),

    sendTest: adminProc.input(announcementWordsSchema).handler(async ({ context, input }) => {
      unwrap(await announcementService.sendTest(context.userId, input));
      return { ok: true };
    }),

    // Only here, never over MCP: a person has to press the button.
    publish: adminProc
      .input(announcementWordsSchema.extend({ notify: z.boolean() }))
      .handler(async ({ context, input }) => {
        const published = unwrap(await announcementService.publish(context.userId, input));
        await record(context, {
          action: "publish_announcement",
          targetType: "announcement",
          targetId: input.changeId,
          targetLabel: input.name,
          details: { text: input.text, recipients: published.recipients },
        });
        return published;
      }),
  },

  webhooks: {
    list: adminProc
      .input(z.object({ search, status: z.enum(["active", "failing", "disabled"]).optional(), ...pageInput }))
      .handler(({ input }) => adminData.apps.webhooks(input)),

    stats: adminProc.handler(() => adminData.apps.webhookStats()),

    deliveries: adminProc
      .input(
        z.object({
          subscriptionId: z.string().optional(),
          status: z.enum(["pending", "succeeded", "retrying", "failed", "gone", "dropped", "skipped"]).optional(),
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.apps.webhookDeliveries(input)),

    setEnabled: adminProc
      .input(z.object({ id: z.string(), enabled: z.boolean() }))
      .handler(async ({ context, input }) => {
        const row = await adminData.apps.setWebhookEnabled(input.id, input.enabled);
        if (!row) throw notFound("Webhook");
        if (!input.enabled) await cancelWebhookDeliveries(input.id).catch(() => {});
        await record(context, {
          action: input.enabled ? "enable_webhook" : "disable_webhook",
          targetType: "webhook",
          targetId: input.id,
          targetLabel: row.host,
          details: { userId: row.userId },
        });
        return { ok: true };
      }),
  },

  queue: {
    overview: adminProc.handler(queueSummaries),

    jobs: adminProc
      .input(z.object({ queue: queueName, state: z.enum(JOB_STATES).default("failed"), ...pageInput }))
      .handler(async ({ input }) => {
        const page = await withTimeout(
          queueAdmin.jobs(input.queue, input.state, input.limit, input.offset),
          5000,
          "Queue",
        );
        const ids = (key: "userId" | "tabId") => [
          ...new Set(page.items.map((j) => j[key]).filter((id): id is string => id !== null)),
        ];
        return { ...page, names: await adminData.ops.names(ids("userId"), ids("tabId")) };
      }),

    act: adminProc
      .input(jobInput.extend({ action: z.enum(["retry", "promote", "remove"]) }))
      .handler(async ({ context, input }) => {
        let found: boolean;
        try {
          found = await queueAdmin[input.action](input.queue, input.jobId);
        } catch (e) {
          // BullMQ refuses when the job has moved on, e.g. it is running now.
          throw new ORPCError("CONFLICT", { message: e instanceof Error ? e.message : String(e) });
        }
        if (!found) throw notFound("Job");
        await record(context, {
          action: `${input.action}_job`,
          targetType: "job",
          targetId: input.jobId,
          targetLabel: input.queue,
        });
        return { ok: true };
      }),

    retryFailed: adminProc.input(z.object({ queue: queueName })).handler(async ({ context, input }) => {
      const count = await queueAdmin.retryFailed(input.queue);
      if (count > 0) {
        await record(context, {
          action: "retry_failed_jobs",
          targetType: "queue",
          targetId: input.queue,
          targetLabel: input.queue,
          details: { count },
        });
      }
      return { count };
    }),

    setPaused: adminProc
      .input(z.object({ queue: queueName, paused: z.boolean() }))
      .handler(async ({ context, input }) => {
        await queueAdmin.setPaused(input.queue, input.paused);
        await record(context, {
          action: input.paused ? "pause_queue" : "resume_queue",
          targetType: "queue",
          targetId: input.queue,
          targetLabel: input.queue,
        });
        return { ok: true };
      }),
  },

  push: adminProc.handler(() => adminData.ops.push()),

  ai: {
    stats: adminProc.input(z.object({ days })).handler(({ input }) => adminData.ops.aiStats(input.days)),
    calls: adminProc
      .input(
        z.object({
          days,
          outcome: z.enum(["success", "low_confidence", "parse_error", "error", "failed"]).optional(),
          userId: z.string().optional(),
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.ops.aiCalls(input)),
  },

  checks: adminProc.handler(() => adminData.checks()),

  log: {
    list: adminProc
      .input(
        z.object({
          search,
          action: z.string().optional(),
          targetType: z.string().optional(),
          targetId: z.string().optional(),
          ...range,
          ...pageInput,
        }),
      )
      .handler(({ input }) => adminData.log.list(input)),
    actions: adminProc.handler(() => adminData.log.actions()),
  },

  system: adminProc.handler(async () => {
    const queueStart = Date.now();
    const queue = await (async () => {
      try {
        // Queues live in Postgres (schema "bullmq"): check the queue tables answer.
        await withTimeout(
          Promise.all([getNotificationsQueue().getJobCounts("waiting"), getKvPool().query("SELECT 1")]),
          3000,
          "Queue check",
        );
        return { ok: true, latencyMs: Date.now() - queueStart };
      } catch (err) {
        return { ok: false, latencyMs: Date.now() - queueStart, error: String(err) };
      }
    })();
    const database = await adminData.ops.system().then(
      (d) => ({ ok: true as const, ...d }),
      (err) => ({ ok: false as const, error: String(err) }),
    );
    const mem = process.memoryUsage();
    return {
      api: {
        startedAt: API_STARTED_AT,
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        env: process.env.NODE_ENV ?? "development",
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      },
      /** Whether things are set up, never their values. */
      config: [
        { name: "Email sending", ok: sendsEmail },
        { name: "Web push keys", ok: !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) },
        { name: "AI entry", ok: !!process.env.OPENROUTER_API_KEY },
        { name: "MCP and API access", ok: isMcpEnabled() },
      ],
      database,
      queue,
      background: getBackgroundStatus(),
    };
  }),

  runJob: adminProc.input(z.object({ name: z.string() })).handler(async ({ context, input }) => {
    let result;
    try {
      result = await runBackgroundJob(input.name);
    } catch (e) {
      await record(context, { action: "run_job", targetType: "schedule", targetId: input.name, targetLabel: input.name, details: { error: String(e) } });
      throw new ORPCError("INTERNAL_SERVER_ERROR", { message: `The job failed: ${e instanceof Error ? e.message : String(e)}` });
    }
    if (result === "unavailable") {
      throw new ORPCError("CONFLICT", { message: "Scheduled jobs don’t run on this server" });
    }
    await record(context, { action: "run_job", targetType: "schedule", targetId: input.name, targetLabel: input.name, details: { result } });
    return { result };
  }),
};
