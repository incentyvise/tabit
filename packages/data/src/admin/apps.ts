import { sql, type SQL } from "drizzle-orm";
import { describeOAuthClient, type OAuthClientDisplay } from "shared";
import { and, daysAgo, like, one, orderBy, personName, rows, safeHost, tabName, type Paged, type SortDir, UTC_NOW } from "./sql.js";

type ClientRow = {
  clientId: string;
  name: string | null;
  uri: string | null;
  redirectUris: string[];
  disabled: boolean;
  createdAt: Date | null;
  users: number;
  webhooks: number;
  writes: number;
  lastUsedAt: Date | null;
};

export type AdminAppListItem = Omit<ClientRow, "name"> & OAuthClientDisplay;

const CLIENT_FROM = sql`
  FROM "oauth_client" c
  LEFT JOIN (SELECT "clientId", count(DISTINCT "userId")::int AS "n" FROM "oauth_consent" GROUP BY 1) us USING ("clientId")
  LEFT JOIN (SELECT "clientId", count(*)::int AS "n" FROM "webhook_subscription" GROUP BY 1) wh USING ("clientId")
  LEFT JOIN (
    SELECT "sourceClientId" AS "clientId", count(*)::int AS "n", max("at") AS "at" FROM (
      SELECT "sourceClientId", "performedAt" AS "at" FROM "expense_audit_log" WHERE "sourceClientId" IS NOT NULL
      UNION ALL
      SELECT "sourceClientId", "performedAt" FROM "settlement_audit_log" WHERE "sourceClientId" IS NOT NULL
    ) x GROUP BY 1
  ) wr USING ("clientId")
  LEFT JOIN (SELECT "clientId", max("createdAt") AS "at" FROM "oauth_refresh_token" GROUP BY 1) tk USING ("clientId")`;

const CLIENT_COLUMNS = sql`
  c."clientId", c."name", c."uri", c."redirectUris", coalesce(c."disabled", false) AS "disabled", c."createdAt",
  coalesce(us."n", 0) AS "users", coalesce(wh."n", 0) AS "webhooks", coalesce(wr."n", 0) AS "writes",
  greatest(wr."at", tk."at") AS "lastUsedAt"`;

function toApp(row: ClientRow): AdminAppListItem {
  return { ...row, ...describeOAuthClient(row) };
}

export type WebhookState = "active" | "failing" | "disabled";

export type AdminWebhookListItem = {
  id: string;
  clientId: string;
  clientLabel: string;
  userId: string;
  userName: string | null;
  url: string;
  host: string;
  status: WebhookState;
  failureCount: number;
  failingSince: Date | null;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  disabledAt: Date | null;
  disabledReason: string | null;
  events: string[] | null;
  createdAt: Date;
  deliveries7d: number;
  failed7d: number;
};

/** Same rule as `webhookStatus`. */
const WEBHOOK_STATE = sql`CASE WHEN w."disabledAt" IS NOT NULL THEN 'disabled'
  WHEN w."failingSince" IS NOT NULL OR w."failureCount" > 0 THEN 'failing' ELSE 'active' END`;

/** Path and query of a webhook URL can hold a secret, so only the start is shown. */
export function maskUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.length > 24 ? `${u.pathname.slice(0, 24)}…` : u.pathname;
    return `${u.host}${path === "/" ? "" : path}${u.search ? "?…" : ""}`;
  } catch {
    return "unknown";
  }
}

export const apps = {
  list: async (opts: {
    search?: string;
    status?: "all" | "used" | "unused" | "disabled";
    sort?: "users" | "writes" | "lastUsedAt" | "createdAt";
    dir?: SortDir;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminAppListItem>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(sql`(c."name" ILIKE ${q} OR c."clientId" ILIKE ${q} OR array_to_string(c."redirectUris", ' ') ILIKE ${q})`);
    }
    if (opts.status === "used") where.push(sql`us."n" > 0`);
    if (opts.status === "unused") where.push(sql`us."n" IS NULL`);
    if (opts.status === "disabled") where.push(sql`c."disabled" = true`);
    const column = {
      users: sql`coalesce(us."n", 0)`,
      writes: sql`coalesce(wr."n", 0)`,
      lastUsedAt: sql`greatest(wr."at", tk."at")`,
      createdAt: sql`c."createdAt"`,
    }[opts.sort ?? "users"];
    const [items, total] = await Promise.all([
      rows<ClientRow>(sql`
        SELECT ${CLIENT_COLUMNS} ${CLIENT_FROM} WHERE ${and(where)}
         ORDER BY ${orderBy(column, opts.dir ?? "desc", sql`c."clientId"`)} LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" ${CLIENT_FROM} WHERE ${and(where)}`),
    ]);
    return { items: items.map(toApp), total: total.total };
  },

  get: async (clientId: string) => {
    const [row] = await rows<ClientRow>(sql`SELECT ${CLIENT_COLUMNS} ${CLIENT_FROM} WHERE c."clientId" = ${clientId}`);
    if (!row) return null;
    const [connected, webhooks] = await Promise.all([
      rows<{ userId: string; name: string | null; email: string; pictureId: string | null; scopes: string[]; connectedAt: Date; writes: number; lastAuthorizedAt: Date | null }>(sql`
        SELECT o."userId", ${personName("u")} AS "name", u."email", pic."id" AS "pictureId", o."scopes", o."createdAt" AS "connectedAt",
               (SELECT count(*)::int FROM "expense_audit_log" a WHERE a."sourceClientId" = ${clientId} AND a."performedById" = u."id") AS "writes",
               (SELECT max(k."createdAt") FROM "oauth_refresh_token" k WHERE k."clientId" = ${clientId} AND k."userId" = u."id") AS "lastAuthorizedAt"
          FROM "oauth_consent" o JOIN "user" u ON u."id" = o."userId"
          LEFT JOIN "user_picture" pic ON pic."userId" = u."id"
         WHERE o."clientId" = ${clientId} ORDER BY o."createdAt" DESC LIMIT 200
      `),
      apps.webhooks({ clientId, limit: 200, offset: 0 }),
    ]);
    return { app: toApp(row), users: connected, webhooks: webhooks.items };
  },

  /** Returns the app's label, or null when there is no such app. */
  setDisabled: async (clientId: string, disabled: boolean): Promise<string | null> => {
    const [row] = await rows<{ name: string | null; redirectUris: string[] }>(sql`
      UPDATE "oauth_client" SET "disabled" = ${disabled}, "updatedAt" = ${UTC_NOW}
       WHERE "clientId" = ${clientId} RETURNING "name", "redirectUris"
    `);
    return row ? describeOAuthClient({ clientId, ...row }).label : null;
  },

  webhooks: async (opts: {
    search?: string;
    status?: WebhookState;
    clientId?: string;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminWebhookListItem>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(sql`(w."id" = ${opts.search} OR c."name" ILIKE ${q} OR u."email" ILIKE ${q} OR u."name" ILIKE ${q}
        OR split_part(w."url", '/', 3) ILIKE ${q})`);
    }
    if (opts.status) where.push(sql`${WEBHOOK_STATE} = ${opts.status}`);
    if (opts.clientId) where.push(sql`w."clientId" = ${opts.clientId}`);
    const from = sql`
      FROM "webhook_subscription" w
      JOIN "user" u ON u."id" = w."userId"
      LEFT JOIN "oauth_client" c ON c."clientId" = w."clientId"
      WHERE ${and(where)}`;
    const [items, total] = await Promise.all([
      rows<
        Omit<AdminWebhookListItem, "clientLabel" | "host"> & {
          clientName: string | null;
          redirectUris: string[] | null;
        }
      >(sql`
        SELECT w."id", w."clientId", w."userId", ${personName("u")} AS "userName", w."url", ${WEBHOOK_STATE} AS "status",
               w."failureCount", w."failingSince", w."lastSuccessAt", w."lastFailureAt", w."disabledAt", w."disabledReason",
               w."events", w."createdAt", c."name" AS "clientName", c."redirectUris",
               (SELECT count(*)::int FROM "webhook_delivery" d
                 WHERE d."subscriptionId" = w."id" AND d."createdAt" > ${daysAgo(7)}) AS "deliveries7d",
               (SELECT count(*)::int FROM "webhook_delivery" d
                 WHERE d."subscriptionId" = w."id" AND d."createdAt" > ${daysAgo(7)} AND d."status" IN ('failed', 'gone')) AS "failed7d"
          ${from}
         ORDER BY (${WEBHOOK_STATE} = 'failing') DESC, w."createdAt" DESC, w."id" LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" ${from}`),
    ]);
    return {
      items: items.map(({ clientName, redirectUris, ...w }) => ({
        ...w,
        clientLabel: describeOAuthClient({
          clientId: w.clientId,
          name: clientName,
          redirectUris,
        }).label,
        host: safeHost(w.url),
        url: maskUrl(w.url),
      })),
      total: total.total,
    };
  },

  webhookStats: () =>
    one<{ active: number; failing: number; disabled: number; deliveries1d: number; failed1d: number }>(sql`
      SELECT count(*) FILTER (WHERE ${WEBHOOK_STATE} = 'active')::int AS "active",
             count(*) FILTER (WHERE ${WEBHOOK_STATE} = 'failing')::int AS "failing",
             count(*) FILTER (WHERE ${WEBHOOK_STATE} = 'disabled')::int AS "disabled",
             (SELECT count(*)::int FROM "webhook_delivery" WHERE "createdAt" > ${daysAgo(1)}) AS "deliveries1d",
             (SELECT count(*)::int FROM "webhook_delivery"
               WHERE "createdAt" > ${daysAgo(1)} AND "status" IN ('failed', 'gone')) AS "failed1d"
        FROM "webhook_subscription" w
    `),

  webhookDeliveries: async (opts: { subscriptionId?: string; status?: string; limit: number; offset: number }) => {
    const where: SQL[] = [];
    if (opts.subscriptionId) where.push(sql`d."subscriptionId" = ${opts.subscriptionId}`);
    if (opts.status) where.push(sql`d."status" = ${opts.status}`);
    const [items, total] = await Promise.all([
      rows<{
        id: string;
        subscriptionId: string;
        eventId: string;
        tabId: string | null;
        tabName: string | null;
        status: string;
        attempts: number;
        lastError: string | null;
        lastStatusCode: number | null;
        createdAt: Date;
        url: string;
      }>(sql`
        SELECT d."id", d."subscriptionId", d."eventId", t."id" AS "tabId", ${tabName("t")} AS "tabName", d."status", d."attempts",
               d."lastError", d."lastStatusCode", d."createdAt", w."url"
          FROM "webhook_delivery" d
          JOIN "webhook_subscription" w ON w."id" = d."subscriptionId"
          LEFT JOIN "tab" t ON t."id" = d."tabId"
         WHERE ${and(where)}
         ORDER BY d."createdAt" DESC, d."id" DESC LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM "webhook_delivery" d WHERE ${and(where)}`),
    ]);
    return { items: items.map(({ url, ...d }) => ({ ...d, host: safeHost(url) })), total: total.total };
  },

  /** Turns a webhook on (clearing its failures) or off. Returns who it belongs to. */
  setWebhookEnabled: async (id: string, enabled: boolean): Promise<{ userId: string; host: string } | null> => {
    const [row] = await rows<{ userId: string; url: string }>(
      enabled
        ? sql`UPDATE "webhook_subscription"
                 SET "disabledAt" = NULL, "disabledReason" = NULL, "failureCount" = 0, "failingSince" = NULL
               WHERE "id" = ${id} RETURNING "userId", "url"`
        : sql`UPDATE "webhook_subscription" SET "disabledAt" = ${UTC_NOW}, "disabledReason" = 'Turned off by Tab support'
               WHERE "id" = ${id} RETURNING "userId", "url"`,
    );
    return row ? { userId: row.userId, host: safeHost(row.url) } : null;
  },
};
