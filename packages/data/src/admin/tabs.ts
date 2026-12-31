import { sql, type SQL } from "drizzle-orm";
import { ledger } from "./ledger.js";
import { recurring } from "./recurring.js";
import {
  and,
  daysAgo,
  like,
  one,
  orderBy,
  personName,
  rows,
  UTC_NOW,
  type Paged,
  type SortDir,
} from "./sql.js";

export type AdminTabListItem = {
  id: string;
  name: string;
  isDirect: boolean;
  currency: string;
  createdAt: Date;
  archivedAt: Date | null;
  memberNames: string | null;
  memberCount: number;
  placeholderCount: number;
  expenseCount: number;
  /** Tab currency. */
  volume: number;
  /** What is still owed in the tab, in its currency. */
  outstanding: number;
  lastActivityAt: Date | null;
};

const LAST_ACTIVITY = sql`greatest(ex."lastAt", st."lastAt")`;

const FROM = sql`
  FROM "tab" t
  LEFT JOIN (
    SELECT "tabId", count(*) FILTER (WHERE "deletedAt" IS NULL)::int AS "n",
           coalesce(sum("amount") FILTER (WHERE "deletedAt" IS NULL), 0)::float8 AS "volume", max("createdAt") AS "lastAt"
      FROM "expense" GROUP BY 1
  ) ex ON ex."tabId" = t."id"
  LEFT JOIN (SELECT "tabId", max("createdAt") AS "lastAt" FROM "settlement" GROUP BY 1) st ON st."tabId" = t."id"`;

export const tabs = {
  list: async (opts: {
    search?: string;
    type?: "all" | "group" | "direct";
    currency?: string;
    status?: "all" | "active30d" | "quiet90d" | "empty" | "archived";
    sort?: "createdAt" | "lastActivityAt" | "expenseCount" | "volume" | "memberCount" | "name";
    dir?: SortDir;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminTabListItem>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(sql`(t."name" ILIKE ${q} OR t."id" = ${opts.search} OR EXISTS (
        SELECT 1 FROM "tab_member" m JOIN "user" u ON u."id" = m."userId"
         WHERE m."tabId" = t."id" AND (u."email" ILIKE ${q} OR u."name" ILIKE ${q} OR u."username" ILIKE ${q})))`);
    }
    if (opts.type === "group") where.push(sql`t."isDirect" = false`);
    if (opts.type === "direct") where.push(sql`t."isDirect" = true`);
    if (opts.currency) where.push(sql`t."currency" = ${opts.currency}`);
    if (opts.status === "active30d") where.push(sql`${LAST_ACTIVITY} > ${daysAgo(30)}`);
    if (opts.status === "quiet90d") where.push(sql`${LAST_ACTIVITY} < ${daysAgo(90)}`);
    if (opts.status === "empty") where.push(sql`coalesce(ex."n", 0) = 0`);
    if (opts.status === "archived") where.push(sql`t."archivedAt" IS NOT NULL`);
    const sort = opts.sort ?? "createdAt";
    const members = sql`(SELECT count(*)::int FROM "tab_member" m WHERE m."tabId" = t."id")`;
    const column = {
      createdAt: sql`t."createdAt"`,
      lastActivityAt: LAST_ACTIVITY,
      expenseCount: sql`coalesce(ex."n", 0)`,
      volume: sql`coalesce(ex."volume", 0)`,
      memberCount: members,
      name: sql`lower(t."name")`,
    }[sort];

    const [items, total] = await Promise.all([
      rows<Omit<AdminTabListItem, "outstanding">>(sql`
        SELECT t."id", t."name", t."isDirect", t."currency", t."createdAt", t."archivedAt",
          (SELECT string_agg(${personName("u")}, ', ' ORDER BY ${personName("u")}) FROM "tab_member" m
             JOIN "user" u ON u."id" = m."userId" WHERE m."tabId" = t."id") AS "memberNames",
          ${members} AS "memberCount",
          (SELECT count(*)::int FROM "tab_participant" p WHERE p."tabId" = t."id" AND p."kind" = 'placeholder' AND p."mergedAt" IS NULL) AS "placeholderCount",
          coalesce(ex."n", 0) AS "expenseCount", coalesce(ex."volume", 0) AS "volume",
          ${LAST_ACTIVITY} AS "lastActivityAt"
        ${FROM} WHERE ${and(where)}
        ORDER BY ${orderBy(column, opts.dir ?? (sort === "name" ? "asc" : "desc"), sql`t."id"`)}
        LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" ${FROM} WHERE ${and(where)}`),
    ]);
    const balances = await ledger.balancesForTabs(items.map((t) => t.id));
    return {
      items: items.map((t) => ({
        ...t,
        outstanding: (balances.get(t.id) ?? []).reduce((sum, b) => sum + Math.max(b.amount, 0), 0),
      })),
      total: total.total,
    };
  },

  get: async (tabId: string) => {
    const tab = await one<
      | { id: string; name: string; isDirect: boolean; currency: string; createdAt: Date; archivedAt: Date | null }
      | undefined
    >(sql`SELECT "id", "name", "isDirect", "currency", "createdAt", "archivedAt" FROM "tab" WHERE "id" = ${tabId}`);
    if (!tab) return null;

    const [members, participants, rules, invites, totals, balances] = await Promise.all([
      rows<{
        userId: string;
        role: string;
        name: string | null;
        email: string;
        username: string | null;
        pictureId: string | null;
      }>(sql`
        SELECT m."userId", m."role", u."name", u."email", u."username", pic."id" AS "pictureId"
          FROM "tab_member" m JOIN "user" u ON u."id" = m."userId"
          LEFT JOIN "user_picture" pic ON pic."userId" = u."id"
         WHERE m."tabId" = ${tabId} ORDER BY m."role" DESC, u."name"
      `),
      rows<{
        id: string;
        kind: string;
        userId: string | null;
        displayName: string;
        mergedInto: string | null;
        mergedAt: Date | null;
        createdAt: Date;
        createdByName: string | null;
      }>(sql`
        SELECT p."id", p."kind", p."userId", p."displayName", p."mergedAt", p."createdAt",
               coalesce(nullif(mu."name", ''), mp."displayName") AS "mergedInto", ${personName("c")} AS "createdByName"
          FROM "tab_participant" p
          LEFT JOIN "tab_participant" mp ON mp."id" = p."mergedIntoParticipantId"
          LEFT JOIN "user" mu ON mu."id" = mp."userId"
          LEFT JOIN "user" c ON c."id" = p."createdByUserId"
         WHERE p."tabId" = ${tabId} ORDER BY p."createdAt", p."id"
      `),
      recurring.rules({ tabId }).then((r) => r.items),
      rows<{ kind: "link" | "request"; id: string; createdAt: Date; expiresAt: Date | null; fromName: string | null; toName: string | null }>(sql`
        SELECT 'link' AS "kind", i."id", i."createdAt", i."expiresAt", ${personName("u")} AS "fromName", NULL AS "toName"
          FROM "pending_tab_invite" i JOIN "user" u ON u."id" = i."createdByUserId"
         WHERE i."tabId" = ${tabId} AND i."expiresAt" > ${UTC_NOW}
        UNION ALL
        SELECT 'request', r."id", r."createdAt", NULL, ${personName("fu")}, ${personName("tu")}
          FROM "tab_invite_request" r
          JOIN "user" fu ON fu."id" = r."fromUserId" JOIN "user" tu ON tu."id" = r."toUserId"
         WHERE r."tabId" = ${tabId} AND r."status" = 'pending'
      `),
      one<{ expenseVolume: number; expenses: number; deletedExpenses: number; settlementVolume: number; settlements: number }>(sql`
        SELECT
          coalesce(sum("amount") FILTER (WHERE "deletedAt" IS NULL), 0)::float8 AS "expenseVolume",
          count(*) FILTER (WHERE "deletedAt" IS NULL)::int AS "expenses",
          count(*) FILTER (WHERE "deletedAt" IS NOT NULL)::int AS "deletedExpenses",
          (SELECT coalesce(sum("amount"), 0)::float8 FROM "settlement" WHERE "tabId" = ${tabId}) AS "settlementVolume",
          (SELECT count(*)::int FROM "settlement" WHERE "tabId" = ${tabId}) AS "settlements"
        FROM "expense" WHERE "tabId" = ${tabId}
      `),
      ledger.balances(tabId, tab.currency),
    ]);

    return { tab, totals, members, participants, recurringRules: rules, invites, ...balances };
  },
};
