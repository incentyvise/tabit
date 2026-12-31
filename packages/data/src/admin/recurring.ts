import { sql, type SQL } from "drizzle-orm";
import { and, like, one, personName, rows, tabName, UTC_NOW, type Paged } from "./sql.js";

export type AdminRecurringRule = {
  id: string;
  tabId: string;
  tabName: string;
  ownerName: string | null;
  ownerUserId: string;
  status: string;
  schedule: unknown;
  template: { description?: string; amount?: number; currency?: string } & Record<string, unknown>;
  startsOn: string;
  endsOn: string | null;
  maxCount: number | null;
  postedCount: number;
  nextDueKey: string;
  pausedAt: Date | null;
  updatedAt: Date;
  lastPostedAt: Date | null;
  sourceClientName: string | null;
  overdue: boolean;
};

/** Due before yesterday (UTC), so no timezone can explain the wait. */
export const RULE_OVERDUE = sql`(r."status" = 'active' AND r."nextDueKey" < to_char(${UTC_NOW}::date - 1, 'YYYY-MM-DD'))`;

export const recurring = {
  rules: async (opts: {
    search?: string;
    tabId?: string;
    userId?: string;
    status?: "active" | "paused_user" | "paused_needs_fix" | "overdue";
    /** Everything when left out. */
    limit?: number;
    offset?: number;
  }): Promise<Paged<AdminRecurringRule>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(sql`(r."template"->>'description' ILIKE ${q} OR t."name" ILIKE ${q}
        OR u."name" ILIKE ${q} OR u."email" ILIKE ${q} OR r."id" = ${opts.search})`);
    }
    if (opts.tabId) where.push(sql`r."tabId" = ${opts.tabId}`);
    if (opts.userId) where.push(sql`r."ownerUserId" = ${opts.userId}`);
    if (opts.status === "overdue") where.push(RULE_OVERDUE);
    else if (opts.status) where.push(sql`r."status" = ${opts.status}`);
    const from = sql`"recurring_expense_rule" r
        JOIN "tab" t ON t."id" = r."tabId"
        JOIN "user" u ON u."id" = r."ownerUserId"
       WHERE ${and(where)}`;
    const [items, { total }] = await Promise.all([
      rows<AdminRecurringRule>(sql`
      SELECT r."id", r."tabId", ${tabName("t")} AS "tabName", ${personName("u")} AS "ownerName",
             r."ownerUserId", r."status", r."schedule", r."template", r."startsOn", r."endsOn", r."maxCount",
             r."postedCount", r."nextDueKey", r."pausedAt", r."updatedAt", r."sourceClientName",
             ${RULE_OVERDUE} AS "overdue",
             (SELECT max(o."createdAt") FROM "recurring_expense_occurrence" o WHERE o."ruleId" = r."id") AS "lastPostedAt"
        FROM ${from}
       ORDER BY (r."status" = 'paused_needs_fix') DESC, ${RULE_OVERDUE} DESC, r."nextDueKey", r."id"
       LIMIT ${opts.limit ?? null} OFFSET ${opts.offset ?? 0}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM ${from}`),
    ]);
    return { items, total };
  },

  overview: async () => {
    const [byStatus, recentOccurrences, fxSnapshots] = await Promise.all([
      rows<{ status: string; count: number }>(sql`
        SELECT CASE WHEN ${RULE_OVERDUE} THEN 'overdue' ELSE r."status" END AS "status", count(*)::int AS "count"
          FROM "recurring_expense_rule" r GROUP BY 1 ORDER BY 2 DESC
      `),
      rows<{
        id: string;
        ruleId: string;
        occurrenceKey: string;
        expenseId: string | null;
        createdAt: Date;
        tabId: string;
        tabName: string;
        description: string | null;
      }>(sql`
        SELECT o."id", o."ruleId", o."occurrenceKey", o."expenseId", o."createdAt", r."tabId", ${tabName("t")} AS "tabName",
               r."template"->>'description' AS "description"
          FROM "recurring_expense_occurrence" o
          JOIN "recurring_expense_rule" r ON r."id" = o."ruleId"
          JOIN "tab" t ON t."id" = r."tabId"
         ORDER BY o."createdAt" DESC LIMIT 50
      `),
      rows<{ id: string; rateDate: string; base: string; fetchedAt: Date; currencyCount: number }>(sql`
        SELECT "id", "rateDate", "base", "fetchedAt", (SELECT count(*)::int FROM jsonb_object_keys("rates")) AS "currencyCount"
          FROM "fx_rate_snapshot" ORDER BY "fetchedAt" DESC LIMIT 30
      `),
    ]);
    return { byStatus, recentOccurrences, fxSnapshots };
  },
};
