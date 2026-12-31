import { aiUsageEvent, db } from "db";
import { sql, type SQL } from "drizzle-orm";
import {
  and,
  classifyUserAgent,
  daysAgo,
  one,
  personName,
  rows,
  safeHost,
  tabName,
  UTC_NOW,
  type Paged,
} from "./sql.js";

export type AiOutcome = "success" | "low_confidence" | "parse_error" | "error";

export type AdminAiCall = {
  id: string;
  userId: string;
  userName: string | null;
  feature: string;
  outcome: string;
  model: string;
  inputChars: number;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  confidence: number | null;
  /** Null when the expense it made is gone. */
  expenseId: string | null;
  errorMessage: string | null;
  createdAt: Date;
};

export const ops = {
  push: async () => {
    const [totals, groups, recent] = await Promise.all([
      one<{ subscriptions: number; users: number; new7d: number; allUsers: number }>(sql`
        SELECT count(*)::int AS "subscriptions", count(DISTINCT "userId")::int AS "users",
               count(*) FILTER (WHERE "createdAt" > ${daysAgo(7)})::int AS "new7d",
               (SELECT count(*)::int FROM "user") AS "allUsers"
          FROM "push_subscription"
      `),
      rows<{ userAgent: string | null; host: string; count: number }>(sql`
        SELECT "userAgent", split_part("endpoint", '/', 3) AS "host", count(*)::int AS "count"
          FROM "push_subscription" GROUP BY 1, 2
      `),
      rows<{ id: string; userId: string; userName: string | null; endpoint: string; userAgent: string | null; createdAt: Date }>(sql`
        SELECT p."id", p."userId", ${personName("u")} AS "userName", p."endpoint", p."userAgent", p."createdAt"
          FROM "push_subscription" p JOIN "user" u ON u."id" = p."userId"
         ORDER BY p."createdAt" DESC LIMIT 100
      `),
    ]);
    const tally = (key: (g: (typeof groups)[number]) => string) => {
      const counts = new Map<string, number>();
      for (const g of groups) counts.set(key(g), (counts.get(key(g)) ?? 0) + g.count);
      return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    };
    return {
      totals,
      byPlatform: tally((g) => classifyUserAgent(g.userAgent)),
      byService: tally((g) => g.host || "unknown"),
      recent: recent.map(({ endpoint, ...s }) => ({
        ...s,
        endpointHost: safeHost(endpoint),
        platform: classifyUserAgent(s.userAgent),
      })),
    };
  },

  aiStats: async (days: number) => {
    const [totals, previous, daily, topUsers, models] = await Promise.all([
      one<{
        calls: number;
        success: number;
        lowConfidence: number;
        parseError: number;
        error: number;
        users: number;
        inputTokens: number;
        outputTokens: number;
        p50LatencyMs: number | null;
        p95LatencyMs: number | null;
        avgConfidence: number | null;
      }>(sql`
        SELECT count(*)::int AS "calls",
               count(*) FILTER (WHERE "outcome" = 'success')::int AS "success",
               count(*) FILTER (WHERE "outcome" = 'low_confidence')::int AS "lowConfidence",
               count(*) FILTER (WHERE "outcome" = 'parse_error')::int AS "parseError",
               count(*) FILTER (WHERE "outcome" = 'error')::int AS "error",
               count(DISTINCT "userId")::int AS "users",
               coalesce(sum("inputTokens"), 0)::float8 AS "inputTokens",
               coalesce(sum("outputTokens"), 0)::float8 AS "outputTokens",
               percentile_cont(0.5) WITHIN GROUP (ORDER BY "latencyMs")::float8 AS "p50LatencyMs",
               percentile_cont(0.95) WITHIN GROUP (ORDER BY "latencyMs")::float8 AS "p95LatencyMs",
               avg("confidence")::float8 AS "avgConfidence"
          FROM "ai_usage_event" WHERE "createdAt" > ${daysAgo(days)}
      `),
      one<{ calls: number }>(sql`
        SELECT count(*)::int AS "calls" FROM "ai_usage_event"
         WHERE "createdAt" > ${daysAgo(days * 2)} AND "createdAt" <= ${daysAgo(days)}
      `),
      rows<{ day: string; success: number; failed: number }>(sql`
        SELECT to_char(d."day", 'YYYY-MM-DD') AS "day",
               count(a."id") FILTER (WHERE a."outcome" = 'success')::int AS "success",
               count(a."id") FILTER (WHERE a."outcome" <> 'success')::int AS "failed"
          FROM (SELECT generate_series(${UTC_NOW}::date - (${days}::int - 1), ${UTC_NOW}::date, interval '1 day') AS "day") d
          LEFT JOIN "ai_usage_event" a ON date_trunc('day', a."createdAt") = d."day"
         GROUP BY d."day" ORDER BY d."day"
      `),
      rows<{ userId: string; name: string | null; calls: number; success: number }>(sql`
        SELECT a."userId", ${personName("u")} AS "name", count(*)::int AS "calls",
               count(*) FILTER (WHERE a."outcome" = 'success')::int AS "success"
          FROM "ai_usage_event" a JOIN "user" u ON u."id" = a."userId"
         WHERE a."createdAt" > ${daysAgo(days)}
         GROUP BY 1, 2 ORDER BY 3 DESC, 2 LIMIT 10
      `),
      rows<{ model: string; calls: number; success: number; avgLatencyMs: number }>(sql`
        SELECT "model", count(*)::int AS "calls", count(*) FILTER (WHERE "outcome" = 'success')::int AS "success",
               avg("latencyMs")::float8 AS "avgLatencyMs"
          FROM "ai_usage_event" WHERE "createdAt" > ${daysAgo(days)} GROUP BY 1 ORDER BY 2 DESC
      `),
    ]);
    return { totals, previousCalls: previous.calls, daily, topUsers, models };
  },

  aiCalls: async (opts: {
    days: number;
    outcome?: AiOutcome | "failed";
    userId?: string;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminAiCall>> => {
    const where: SQL[] = [sql`a."createdAt" > ${daysAgo(opts.days)}`];
    if (opts.outcome === "failed") where.push(sql`a."outcome" <> 'success'`);
    else if (opts.outcome) where.push(sql`a."outcome" = ${opts.outcome}`);
    if (opts.userId) where.push(sql`a."userId" = ${opts.userId}`);
    const [items, total] = await Promise.all([
      rows<AdminAiCall>(sql`
        SELECT a."id", a."userId", ${personName("u")} AS "userName", a."feature", a."outcome", a."model", a."inputChars",
               a."inputTokens", a."outputTokens", a."latencyMs", a."confidence"::float8 AS "confidence",
               e."id" AS "expenseId", a."errorMessage", a."createdAt"
          FROM "ai_usage_event" a
          JOIN "user" u ON u."id" = a."userId"
          LEFT JOIN "expense" e ON e."id" = a."expenseId"
         WHERE ${and(where)}
         ORDER BY a."createdAt" DESC, a."id" DESC LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM "ai_usage_event" a WHERE ${and(where)}`),
    ]);
    return { items, total: total.total };
  },

  recordAiUsage: async (event: typeof aiUsageEvent.$inferInsert): Promise<void> => {
    await db.insert(aiUsageEvent).values(event);
  },

  /** Names for the people and tabs that queued jobs are about. Ids that are gone are left out. */
  names: async (userIds: string[], tabIds: string[]): Promise<Record<string, string>> => {
    const list = (ids: string[]) => sql.join(ids.map((id) => sql`${id}`), sql`, `);
    const found = await Promise.all([
      userIds.length
        ? rows<{ id: string; name: string }>(
            sql`SELECT u."id", ${personName("u")} AS "name" FROM "user" u WHERE u."id" IN (${list(userIds)})`,
          )
        : [],
      tabIds.length
        ? rows<{ id: string; name: string }>(
            sql`SELECT t."id", ${tabName("t")} AS "name" FROM "tab" t WHERE t."id" IN (${list(tabIds)})`,
          )
        : [],
    ]);
    return Object.fromEntries(found.flat().map((r) => [r.id, r.name]));
  },

  system: async () => {
    const start = Date.now();
    await db.execute(sql`SELECT 1`);
    const dbLatencyMs = Date.now() - start;
    const [info, tables, migrations] = await Promise.all([
      one<{ version: string; databaseSize: string; connections: number; maxConnections: number; cacheHitRate: number | null }>(sql`
        SELECT version() AS "version", pg_size_pretty(pg_database_size(current_database())) AS "databaseSize",
               (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS "connections",
               current_setting('max_connections')::int AS "maxConnections",
               (SELECT blks_hit::float8 / nullif(blks_hit + blks_read, 0) FROM pg_stat_database
                 WHERE datname = current_database()) AS "cacheHitRate"
      `),
      rows<{ table: string; rows: number; size: string; bytes: number }>(sql`
        SELECT schemaname || '.' || relname AS "table", n_live_tup::int AS "rows",
               pg_size_pretty(pg_total_relation_size(relid)) AS "size",
               pg_total_relation_size(relid)::float8 AS "bytes"
          FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC
      `),
      rows<{ id: number; hash: string; createdAt: number }>(sql`
        SELECT id, hash, created_at::float8 AS "createdAt" FROM drizzle.__drizzle_migrations ORDER BY id DESC LIMIT 10
      `).catch((): { id: number; hash: string; createdAt: number }[] => []),
    ]);
    return { dbLatencyMs, ...info, tables, migrations };
  },
};
