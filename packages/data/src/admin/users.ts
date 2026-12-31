import { db } from "db";
import { sql, type SQL } from "drizzle-orm";
import { oauthApp } from "../oauth-app.js";
import { webhook as webhookData, webhookStatus } from "../webhook.js";
import { ledger } from "./ledger.js";
import {
  and,
  classifyUserAgent,
  daysAgo,
  LAST_SEEN,
  like,
  one,
  orderBy,
  personName,
  rows,
  safeHost,
  UTC_NOW,
  type Paged,
  type SortDir,
} from "./sql.js";

export type AdminUserListItem = {
  id: string;
  name: string | null;
  username: string | null;
  email: string;
  image: string | null;
  pictureId: string | null;
  role: string | null;
  banned: boolean;
  defaultCurrency: string | null;
  createdAt: Date;
  lastSeenAt: Date | null;
  tabCount: number;
  expenseCount: number;
};

export type UserFilter =
  | "all"
  | "admins"
  | "banned"
  | "unfinished"
  | "active7d"
  | "inactive30d"
  | "noTabs"
  | "push";

/** A ban with an end date stops counting once that date has passed. */
const BANNED = sql`(coalesce(u."banned", false) AND (u."banExpires" IS NULL OR u."banExpires" > ${UTC_NOW}))`;

const LIST_COLUMNS = sql`
  u."id", u."name", u."username", u."email", u."image", pic."id" AS "pictureId", u."role", ${BANNED} AS "banned",
  u."defaultCurrency", u."createdAt", seen."at" AS "lastSeenAt",
  coalesce(tabs."n", 0) AS "tabCount", coalesce(added."n", 0) AS "expenseCount"`;

const LIST_FROM = sql`
  FROM "user" u
  LEFT JOIN "user_picture" pic ON pic."userId" = u."id"
  LEFT JOIN ${LAST_SEEN} seen ON seen."userId" = u."id"
  LEFT JOIN (SELECT "userId", count(*)::int AS "n" FROM "tab_member" GROUP BY 1) tabs ON tabs."userId" = u."id"
  LEFT JOIN (
    SELECT "performedById", count(*)::int AS "n" FROM "expense_audit_log" WHERE "action" = 'create' GROUP BY 1
  ) added ON added."performedById" = u."id"`;

export const users = {
  list: async (opts: {
    search?: string;
    filter?: UserFilter;
    sort?: "createdAt" | "lastSeenAt" | "expenseCount" | "tabCount" | "name";
    dir?: SortDir;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminUserListItem>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(
        sql`(u."email" ILIKE ${q} OR u."name" ILIKE ${q} OR u."username" ILIKE ${q} OR u."id" = ${opts.search})`,
      );
    }
    const filter: Partial<Record<UserFilter, SQL>> = {
      admins: sql`u."role" = 'admin'`,
      banned: BANNED,
      unfinished: sql`u."username" IS NULL`,
      active7d: sql`seen."at" > ${daysAgo(7)}`,
      inactive30d: sql`(seen."at" IS NULL OR seen."at" < ${daysAgo(30)})`,
      noTabs: sql`tabs."n" IS NULL`,
      push: sql`EXISTS (SELECT 1 FROM "push_subscription" ps WHERE ps."userId" = u."id")`,
    };
    const chosen = filter[opts.filter ?? "all"];
    if (chosen) where.push(chosen);
    const sort = opts.sort ?? "createdAt";
    const column = {
      createdAt: sql`u."createdAt"`,
      lastSeenAt: sql`seen."at"`,
      expenseCount: sql`coalesce(added."n", 0)`,
      tabCount: sql`coalesce(tabs."n", 0)`,
      name: sql`lower(${personName("u")})`,
    }[sort];
    const [items, total] = await Promise.all([
      rows<AdminUserListItem>(sql`
        SELECT ${LIST_COLUMNS} ${LIST_FROM} WHERE ${and(where)}
         ORDER BY ${orderBy(column, opts.dir ?? (sort === "name" ? "asc" : "desc"), sql`u."id"`)}
         LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" ${LIST_FROM} WHERE ${and(where)}`),
    ]);
    return { items, total: total.total };
  },

  get: async (userId: string) => {
    const user = await one<
      | (AdminUserListItem & {
          emailVerified: boolean;
          timezone: string | null;
          banReason: string | null;
          banExpires: Date | null;
          updatedAt: Date;
        })
      | undefined
    >(sql`
      SELECT ${LIST_COLUMNS}, u."emailVerified", u."timezone", u."banReason", u."banExpires", u."updatedAt"
      ${LIST_FROM} WHERE u."id" = ${userId}
    `);
    if (!user) return null;

    const [stats, tabs, sessions, connectedApps, pushSubscriptions, preferences, ai, requests] = await Promise.all([
      one<{ settlementsRecorded: number; friends: number; groupTabs: number; recurringRules: number; aiCalls: number }>(sql`
        SELECT
          (SELECT count(*)::int FROM "settlement_audit_log" WHERE "performedById" = ${userId} AND "action" = 'create') AS "settlementsRecorded",
          (SELECT count(*)::int FROM "tab_member" m JOIN "tab" t ON t."id" = m."tabId"
            WHERE m."userId" = ${userId} AND t."isDirect" = true) AS "friends",
          (SELECT count(*)::int FROM "tab_member" m JOIN "tab" t ON t."id" = m."tabId"
            WHERE m."userId" = ${userId} AND t."isDirect" = false) AS "groupTabs",
          (SELECT count(*)::int FROM "recurring_expense_rule" WHERE "ownerUserId" = ${userId}) AS "recurringRules",
          (SELECT count(*)::int FROM "ai_usage_event" WHERE "userId" = ${userId}) AS "aiCalls"
      `),
      rows<{
        id: string;
        name: string;
        isDirect: boolean;
        currency: string;
        role: string;
        createdAt: Date;
        archivedAt: Date | null;
        memberNames: string | null;
        expenseCount: number;
        lastActivityAt: Date | null;
      }>(sql`
        SELECT t."id", t."name", t."isDirect", t."currency", m."role", t."createdAt", t."archivedAt",
          (SELECT string_agg(${personName("ou")}, ', ' ORDER BY ${personName("ou")}) FROM "tab_member" om
             JOIN "user" ou ON ou."id" = om."userId" WHERE om."tabId" = t."id" AND om."userId" <> ${userId}) AS "memberNames",
          (SELECT count(*)::int FROM "expense" e WHERE e."tabId" = t."id" AND e."deletedAt" IS NULL) AS "expenseCount",
          greatest(
            (SELECT max(e."createdAt") FROM "expense" e WHERE e."tabId" = t."id"),
            (SELECT max(s."createdAt") FROM "settlement" s WHERE s."tabId" = t."id")
          ) AS "lastActivityAt"
        FROM "tab_member" m JOIN "tab" t ON t."id" = m."tabId"
        WHERE m."userId" = ${userId} ORDER BY "lastActivityAt" DESC NULLS LAST, t."createdAt" DESC
      `),
      rows<{
        id: string;
        ipAddress: string | null;
        userAgent: string | null;
        createdAt: Date;
        updatedAt: Date;
        expiresAt: Date;
        impersonatedBy: string | null;
      }>(sql`
        SELECT "id", "ipAddress", "userAgent", "createdAt", "updatedAt", "expiresAt", "impersonatedBy"
          FROM "session" WHERE "userId" = ${userId} AND "expiresAt" > ${UTC_NOW} ORDER BY "updatedAt" DESC
      `),
      oauthApp.listForUser(userId),
      rows<{ id: string; endpoint: string; userAgent: string | null; createdAt: Date }>(sql`
        SELECT "id", "endpoint", "userAgent", "createdAt" FROM "push_subscription"
         WHERE "userId" = ${userId} ORDER BY "createdAt" DESC
      `),
      rows<{ key: string; value: string; updatedAt: Date }>(sql`
        SELECT "key", "value", "updatedAt" FROM "user_preference" WHERE "userId" = ${userId} ORDER BY "key"
      `),
      rows<{
        id: string;
        feature: string;
        outcome: string;
        inputChars: number;
        latencyMs: number;
        confidence: number | null;
        errorMessage: string | null;
        createdAt: Date;
      }>(sql`
        SELECT "id", "feature", "outcome", "inputChars", "latencyMs", "confidence"::float8 AS "confidence", "errorMessage", "createdAt"
          FROM "ai_usage_event" WHERE "userId" = ${userId} ORDER BY "createdAt" DESC LIMIT 20
      `),
      rows<{ id: string; kind: "friend" | "tab"; incoming: boolean; otherUserId: string; otherName: string | null; tabName: string | null; createdAt: Date }>(sql`
        SELECT r."id", 'friend' AS "kind", (r."toUserId" = ${userId}) AS "incoming", o."id" AS "otherUserId",
               ${personName("o")} AS "otherName", NULL AS "tabName", r."createdAt"
          FROM "friend_request" r JOIN "user" o ON o."id" = CASE WHEN r."toUserId" = ${userId} THEN r."fromUserId" ELSE r."toUserId" END
         WHERE r."status" = 'pending' AND ${userId} IN (r."fromUserId", r."toUserId")
        UNION ALL
        SELECT r."id", 'tab', (r."toUserId" = ${userId}), o."id", ${personName("o")}, t."name", r."createdAt"
          FROM "tab_invite_request" r JOIN "tab" t ON t."id" = r."tabId"
          JOIN "user" o ON o."id" = CASE WHEN r."toUserId" = ${userId} THEN r."fromUserId" ELSE r."toUserId" END
         WHERE r."status" = 'pending' AND ${userId} IN (r."fromUserId", r."toUserId")
        ORDER BY "createdAt" DESC
      `),
    ]);

    const [subs, balances] = await Promise.all([
      webhookData.listForUser(userId),
      ledger.balancesForTabs(tabs.map((t) => t.id)),
    ]);
    const lastDeliveries = await webhookData.lastDeliveries(subs.map((s) => s.id));
    const subByClient = new Map(subs.map((s) => [s.clientId, s]));

    return {
      user,
      stats,
      tabs: tabs.map((t) => ({
        ...t,
        /** Tab currency. Positive: this person is owed. */
        balance: balances.get(t.id)?.find((b) => b.userId === userId)?.amount ?? 0,
      })),
      sessions: sessions.map((s) => ({ ...s, platform: classifyUserAgent(s.userAgent) })),
      connectedApps: connectedApps.map((a) => {
        const s = subByClient.get(a.clientId);
        const last = s ? lastDeliveries.get(s.id) : undefined;
        return {
          ...a,
          webhook: s
            ? {
                id: s.id,
                status: webhookStatus(s),
                failureCount: s.failureCount,
                lastSuccessAt: s.lastSuccessAt,
                lastFailureAt: s.lastFailureAt,
                disabledReason: s.disabledReason,
                lastDelivery: last
                  ? {
                      status: last.status,
                      statusCode: last.lastStatusCode,
                      error: last.lastError,
                      attempts: last.attempts,
                      at: last.createdAt,
                    }
                  : null,
              }
            : null,
        };
      }),
      pushSubscriptions: pushSubscriptions.map(({ endpoint, ...p }) => ({
        ...p,
        endpointHost: safeHost(endpoint),
        platform: classifyUserAgent(p.userAgent),
      })),
      preferences,
      ai,
      requests,
    };
  },

  /** Name and email, to label admin-log entries. */
  label: async (userId: string): Promise<string | null> => {
    const row = await one<{ email: string } | undefined>(sql`SELECT "email" FROM "user" WHERE "id" = ${userId}`);
    return row?.email ?? null;
  },

  /** Raw session token by id (for revoking via Better Auth). */
  sessionToken: async (sessionId: string): Promise<{ token: string; userId: string } | null> => {
    const row = await one<{ token: string; userId: string } | undefined>(sql`
      SELECT "token", "userId" FROM "session" WHERE "id" = ${sessionId}
    `);
    return row ?? null;
  },

  setRole: async (userId: string, role: "admin" | "user"): Promise<void> => {
    await db.execute(sql`UPDATE "user" SET "role" = ${role}, "updatedAt" = ${UTC_NOW} WHERE "id" = ${userId}`);
  },

  removePushSubscription: async (id: string): Promise<{ userId: string } | null> => {
    const [row] = await rows<{ userId: string }>(sql`
      DELETE FROM "push_subscription" WHERE "id" = ${id} RETURNING "userId"
    `);
    return row ?? null;
  },
};
