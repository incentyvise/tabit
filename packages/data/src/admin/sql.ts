import { db } from "db";
import { sql, type SQL } from "drizzle-orm";

/**
 * Helpers for the admin console's raw SQL. Column names are camelCase, so
 * they are quoted everywhere.
 */

// drizzle's pg driver returns `timestamp` columns from raw queries as zone-less strings; they're stored as
// UTC (same assumption drizzle makes for typed selects), so parse them back into Dates.
const PG_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/;

export function reviveTimestamps(row: Record<string, unknown>): Record<string, unknown> {
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "string" && PG_TIMESTAMP.test(value)) {
      row[key] = new Date(`${value.replace(" ", "T")}Z`);
    }
  }
  return row;
}

export async function rows<T>(query: SQL): Promise<T[]> {
  const result = await db.execute(query);
  return (result.rows as Record<string, unknown>[]).map(reviveTimestamps) as T[];
}

export async function one<T>(query: SQL): Promise<T> {
  const [row] = await rows<T>(query);
  return row as T;
}

/** An ILIKE pattern that matches `q` anywhere, with its wildcards escaped. */
export function like(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function and(conditions: SQL[]): SQL {
  return conditions.length === 0 ? sql`true` : sql.join(conditions, sql` AND `);
}

/**
 * The current time as a zone-less UTC timestamp, like the columns hold.
 * Plain `now()` would be read in the server's timezone when compared to them.
 */
export const UTC_NOW = sql`(now() AT TIME ZONE 'utc')`;

/** A Date as a zone-less UTC timestamp. The driver would send local time. */
export function utc(date: Date): SQL {
  return sql`${date.toISOString()}::timestamp`;
}

export function daysAgo(days: number): SQL {
  return sql`(${UTC_NOW} - make_interval(days => ${days}::int))`;
}

export type SortDir = "asc" | "desc";

/** ORDER BY for one column, with an id to keep pages stable. Nulls go last. */
export function orderBy(column: SQL, dir: SortDir, id: SQL): SQL {
  return dir === "asc"
    ? sql`${column} ASC NULLS LAST, ${id} ASC`
    : sql`${column} DESC NULLS LAST, ${id} DESC`;
}

export type Paged<T> = { items: T[]; total: number };

/**
 * Everything a person did to a ledger. Expenses that a recurring rule posted
 * on its own don't count: they are logged in the owner's name.
 */
export const USER_ACTIVITY = sql`(
  SELECT "performedById" AS "userId", "performedAt" AS "at"
    FROM "expense_audit_log" WHERE "action" <> 'create_from_recurring'
  UNION ALL
  SELECT "performedById", "performedAt" FROM "settlement_audit_log"
)`;

/** Latest sign of life per user: app use (sessions, except impersonated ones) or a ledger change. */
export const LAST_SEEN = sql`(
  SELECT "userId", max("at") AS "at" FROM (
    SELECT "userId", "updatedAt" AS "at" FROM "session" WHERE "impersonatedBy" IS NULL
    UNION ALL SELECT "userId", "at" FROM ${USER_ACTIVITY} act
  ) seen GROUP BY 1
)`;

/** How a person is shown when there is only room for one name. */
export function personName(alias: string): SQL {
  const a = sql.identifier(alias);
  return sql`coalesce(nullif(${a}."name", ''), ${a}."username", ${a}."email")`;
}

/** Friend tabs are all stored under the same made-up name, so say what they are instead. */
export function tabName(alias: string): SQL {
  const t = sql.identifier(alias);
  return sql`CASE WHEN ${t}."isDirect" THEN 'Friend tab' ELSE ${t}."name" END`;
}

export function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "unknown";
  }
}

export function classifyUserAgent(ua: string | null): string {
  if (!ua) return "Unknown";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Linux|CrOS/i.test(ua)) return "Linux";
  return "Other";
}
