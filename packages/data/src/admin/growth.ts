import { sql, type SQL } from "drizzle-orm";
import { RULE_OVERDUE } from "./recurring.js";
import { daysAgo, one, rows, USER_ACTIVITY, UTC_NOW } from "./sql.js";

export type PeriodValue = { value: number; previous: number };

export type VolumeRow = {
  currency: string;
  count: number;
  /** In the currency itself. */
  total: number;
  /** Null when no exchange rate is stored for it. */
  approxUsd: number | null;
};

/**
 * USD per unit of each currency, from stored rate snapshots (newest first).
 * Uses a direct pair when there is one, then goes through any shared base.
 */
export function usdRates(snapshots: Array<{ base: string; rates: Record<string, number> }>): Map<string, number> {
  const usd = new Map<string, number>([["USD", 1]]);
  const set = (currency: string, rate: number) => {
    if (!usd.has(currency) && Number.isFinite(rate) && rate > 0) usd.set(currency, rate);
  };
  for (const s of snapshots) {
    if (s.base === "USD") for (const [c, r] of Object.entries(s.rates)) set(c, 1 / r);
    else if (s.rates.USD) set(s.base, s.rates.USD);
  }
  // Two rounds reach a currency that is two hops away (CHF -> EUR -> USD).
  for (let i = 0; i < 2; i++) {
    for (const s of snapshots) {
      const baseUsd = usd.get(s.base);
      for (const [c, r] of Object.entries(s.rates)) {
        if (baseUsd !== undefined) set(c, baseUsd / r);
        else if (usd.has(c)) set(s.base, usd.get(c)! * r);
      }
    }
  }
  return usd;
}

/** Counts rows of `from` in the last `days` days and in the same stretch before that. */
function period(from: SQL, at: SQL, days: number, what: SQL = sql`*`): Promise<PeriodValue> {
  return one<PeriodValue>(sql`
    SELECT count(${what}) FILTER (WHERE ${at} > ${daysAgo(days)})::int AS "value",
           count(${what}) FILTER (WHERE ${at} <= ${daysAgo(days)})::int AS "previous"
      FROM ${from} WHERE ${at} > ${daysAgo(days * 2)}
  `);
}

/** Days are charted one by one up to this long; longer ranges by week. */
export const MAX_DAILY_RANGE = 92;

/** One row per bucket of the range, for grouping by `date_trunc`. */
function buckets(days: number): { unit: SQL; series: SQL } {
  const unit = days > MAX_DAILY_RANGE ? sql`'week'` : sql`'day'`;
  return {
    unit,
    series: sql`(SELECT generate_series(
      date_trunc(${unit}, ${UTC_NOW} - make_interval(days => ${days - 1}::int)),
      date_trunc(${unit}, ${UTC_NOW}), ('1 ' || ${unit})::interval) AS "bucket")`,
  };
}

export const growth = {
  overview: async (days: number) => {
    const activity = sql`${USER_ACTIVITY} act`;
    const [newUsers, activeUsers, expenses, settlements, newTabs, aiCalls, totals, volume, snapshots, signups, attention] =
      await Promise.all([
        period(sql`"user"`, sql`"createdAt"`, days),
        period(activity, sql`act."at"`, days, sql`DISTINCT act."userId"`),
        period(sql`"expense"`, sql`"createdAt"`, days),
        period(sql`"settlement"`, sql`"createdAt"`, days),
        period(sql`"tab"`, sql`"createdAt"`, days),
        period(sql`"ai_usage_event"`, sql`"createdAt"`, days),
        one<{
          users: number;
          groupTabs: number;
          directTabs: number;
          expenses: number;
          settlements: number;
          activeRules: number;
          pushUsers: number;
          appUsers: number;
        }>(sql`
          SELECT
            (SELECT count(*)::int FROM "user") AS "users",
            (SELECT count(*)::int FROM "tab" WHERE NOT "isDirect") AS "groupTabs",
            (SELECT count(*)::int FROM "tab" WHERE "isDirect") AS "directTabs",
            (SELECT count(*)::int FROM "expense" WHERE "deletedAt" IS NULL) AS "expenses",
            (SELECT count(*)::int FROM "settlement") AS "settlements",
            (SELECT count(*)::int FROM "recurring_expense_rule" WHERE "status" = 'active') AS "activeRules",
            (SELECT count(DISTINCT "userId")::int FROM "push_subscription") AS "pushUsers",
            (SELECT count(DISTINCT "userId")::int FROM "oauth_consent") AS "appUsers"
        `),
        rows<{ currency: string; count: number; total: number }>(sql`
          SELECT "currency", count(*)::int AS "count", sum("originalAmount")::float8 AS "total"
            FROM "expense" WHERE "deletedAt" IS NULL AND "createdAt" > ${daysAgo(days)} GROUP BY 1
        `),
        rows<{ base: string; rates: Record<string, number> }>(sql`
          SELECT "base", "rates" FROM "fx_rate_snapshot" ORDER BY "rateDate" DESC, "fetchedAt" DESC LIMIT 200
        `),
        rows<{
          id: string;
          name: string | null;
          email: string;
          username: string | null;
          pictureId: string | null;
          createdAt: Date;
          expenseCount: number;
        }>(sql`
          SELECT u."id", u."name", u."email", u."username", pic."id" AS "pictureId", u."createdAt",
                 (SELECT count(*)::int FROM "expense_audit_log" a
                   WHERE a."performedById" = u."id" AND a."action" = 'create') AS "expenseCount"
            FROM (SELECT * FROM "user" ORDER BY "createdAt" DESC LIMIT 8) u
            LEFT JOIN "user_picture" pic ON pic."userId" = u."id" ORDER BY u."createdAt" DESC
        `),
        one<{
          rulesNeedFix: number;
          rulesOverdue: number;
          webhooksFailing: number;
          webhooksDisabled: number;
          aiCalls1d: number;
          aiErrors1d: number;
          fxFetchedAt: Date | null;
        }>(sql`
          SELECT
            (SELECT count(*)::int FROM "recurring_expense_rule" WHERE "status" = 'paused_needs_fix') AS "rulesNeedFix",
            (SELECT count(*)::int FROM "recurring_expense_rule" r WHERE ${RULE_OVERDUE}) AS "rulesOverdue",
            (SELECT count(*)::int FROM "webhook_subscription"
              WHERE "disabledAt" IS NULL AND ("failingSince" IS NOT NULL OR "failureCount" > 0)) AS "webhooksFailing",
            (SELECT count(*)::int FROM "webhook_subscription" WHERE "disabledAt" > ${daysAgo(7)}) AS "webhooksDisabled",
            (SELECT count(*)::int FROM "ai_usage_event" WHERE "createdAt" > ${daysAgo(1)}) AS "aiCalls1d",
            (SELECT count(*)::int FROM "ai_usage_event"
              WHERE "createdAt" > ${daysAgo(1)} AND "outcome" IN ('error', 'parse_error')) AS "aiErrors1d",
            (SELECT max("fetchedAt") FROM "fx_rate_snapshot") AS "fxFetchedAt"
        `),
      ]);

    const usd = usdRates(snapshots);
    const volumeByCurrency: VolumeRow[] = volume
      .map((v) => {
        const rate = usd.get(v.currency);
        return { ...v, approxUsd: rate === undefined ? null : v.total * rate };
      })
      .sort((a, b) => (b.approxUsd ?? -1) - (a.approxUsd ?? -1) || b.count - a.count);

    return {
      metrics: { newUsers, activeUsers, expenses, settlements, newTabs, aiCalls },
      totals,
      volumeByCurrency,
      recentSignups: signups,
      attention,
    };
  },

  timeseries: async (days: number) => {
    const { unit, series } = buckets(days);
    const count = (from: SQL, at: SQL, what: SQL = sql`*`) => sql`(
      SELECT date_trunc(${unit}, ${at}) AS "bucket", count(${what})::int AS "n" FROM ${from}
       WHERE ${at} >= (SELECT min("bucket") FROM ${series} b) GROUP BY 1)`;
    const points = await rows<{
      day: string;
      signups: number;
      activeUsers: number;
      expenses: number;
      settlements: number;
      tabs: number;
    }>(sql`
      SELECT to_char(d."bucket", 'YYYY-MM-DD') AS "day",
             coalesce(su."n", 0) AS "signups", coalesce(ac."n", 0) AS "activeUsers",
             coalesce(ex."n", 0) AS "expenses", coalesce(se."n", 0) AS "settlements", coalesce(ta."n", 0) AS "tabs"
        FROM ${series} d
        LEFT JOIN ${count(sql`"user"`, sql`"createdAt"`)} su USING ("bucket")
        LEFT JOIN ${count(sql`${USER_ACTIVITY} act`, sql`act."at"`, sql`DISTINCT act."userId"`)} ac USING ("bucket")
        LEFT JOIN ${count(sql`"expense"`, sql`"createdAt"`)} ex USING ("bucket")
        LEFT JOIN ${count(sql`"settlement"`, sql`"createdAt"`)} se USING ("bucket")
        LEFT JOIN ${count(sql`"tab"`, sql`"createdAt"`)} ta USING ("bucket")
       ORDER BY d."bucket"
    `);
    return { unit: days > MAX_DAILY_RANGE ? ("week" as const) : ("day" as const), points };
  },

  /** What people who signed up in the last `days` days (or ever) have done since. */
  funnel: (days: number | null) =>
    one<{
      signedUp: number;
      profileComplete: number;
      joinedTab: number;
      firstExpense: number;
      fiveExpenses: number;
      settledUp: number;
      medianHoursToFirstExpense: number | null;
    }>(sql`
      WITH cohort AS (
        SELECT "id", "username", "createdAt" FROM "user" WHERE ${days === null ? sql`true` : sql`"createdAt" > ${daysAgo(days)}`}
      ), added AS (
        SELECT "performedById" AS "id", count(*) AS "n", min("performedAt") AS "firstAt"
          FROM "expense_audit_log" WHERE "action" = 'create' GROUP BY 1
      )
      SELECT count(*)::int AS "signedUp",
             count(*) FILTER (WHERE c."username" IS NOT NULL)::int AS "profileComplete",
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "tab_member" m WHERE m."userId" = c."id"))::int AS "joinedTab",
             count(*) FILTER (WHERE a."n" >= 1)::int AS "firstExpense",
             count(*) FILTER (WHERE a."n" >= 5)::int AS "fiveExpenses",
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "settlement_audit_log" s WHERE s."performedById" = c."id"))::int AS "settledUp",
             percentile_cont(0.5) WITHIN GROUP (ORDER BY greatest(extract(epoch FROM a."firstAt" - c."createdAt"), 0) / 3600)::float8
               AS "medianHoursToFirstExpense"
        FROM cohort c LEFT JOIN added a USING ("id")
    `),

  /** Of the people who signed up in each week, how many changed a ledger in each week since. */
  retention: async (weeks: number) => {
    const [cohorts, active] = await Promise.all([
      rows<{ week: string; size: number; age: number }>(sql`
        SELECT to_char(w."week", 'YYYY-MM-DD') AS "week", count(u."id")::int AS "size",
               (extract(epoch FROM date_trunc('week', ${UTC_NOW}) - w."week") / 604800)::int AS "age"
          FROM (SELECT generate_series(date_trunc('week', ${UTC_NOW}) - make_interval(weeks => ${weeks - 1}::int),
                                       date_trunc('week', ${UTC_NOW}), interval '1 week') AS "week") w
          LEFT JOIN "user" u ON date_trunc('week', u."createdAt") = w."week"
         GROUP BY w."week" ORDER BY w."week"
      `),
      rows<{ week: string; age: number; users: number }>(sql`
        SELECT to_char(date_trunc('week', u."createdAt"), 'YYYY-MM-DD') AS "week",
               (extract(epoch FROM date_trunc('week', act."at") - date_trunc('week', u."createdAt")) / 604800)::int AS "age",
               count(DISTINCT u."id")::int AS "users"
          FROM "user" u JOIN ${USER_ACTIVITY} act ON act."userId" = u."id"
         WHERE u."createdAt" >= date_trunc('week', ${UTC_NOW}) - make_interval(weeks => ${weeks - 1}::int)
         GROUP BY 1, 2
      `),
    ]);
    const byCell = new Map(active.map((a) => [`${a.week} ${a.age}`, a.users]));
    return cohorts.map((c) => ({
      week: c.week,
      size: c.size,
      /** One count per week since sign-up, the current week included. */
      active: Array.from({ length: c.age + 1 }, (_, age) => byCell.get(`${c.week} ${age}`) ?? 0),
    }));
  },

  breakdowns: async (days: number) => {
    const [via, splitTypes, currencies, tabSizes] = await Promise.all([
      rows<{ name: string; count: number }>(sql`
        SELECT CASE WHEN "recurringRuleId" IS NOT NULL THEN 'Repeating'
                    WHEN "source" IS NOT NULL THEN coalesce("sourceClientName", 'Connected app')
                    ELSE 'Tab app' END AS "name", count(*)::int AS "count"
          FROM "expense" WHERE "createdAt" > ${daysAgo(days)} GROUP BY 1 ORDER BY 2 DESC LIMIT 8
      `),
      rows<{ name: string; count: number }>(sql`
        SELECT "splitType" AS "name", count(*)::int AS "count"
          FROM "expense" WHERE "createdAt" > ${daysAgo(days)} GROUP BY 1 ORDER BY 2 DESC
      `),
      rows<{ name: string; count: number }>(sql`
        SELECT coalesce("defaultCurrency", 'Not set') AS "name", count(*)::int AS "count"
          FROM "user" GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8
      `),
      rows<{ name: string; count: number }>(sql`
        SELECT CASE WHEN "n" <= 1 THEN 'Just one person' WHEN "n" <= 3 THEN '2 to 3 people'
                    WHEN "n" <= 6 THEN '4 to 6 people' ELSE '7 or more' END AS "name",
               count(*)::int AS "count", min("n") AS "sort"
          FROM (SELECT t."id", (SELECT count(*) FROM "tab_participant" p
                                 WHERE p."tabId" = t."id" AND p."mergedAt" IS NULL) AS "n"
                  FROM "tab" t WHERE NOT t."isDirect") x
         GROUP BY 1 ORDER BY 3
      `),
    ]);
    return { via, splitTypes, currencies, tabSizes: tabSizes.map(({ name, count }) => ({ name, count })) };
  },
};
