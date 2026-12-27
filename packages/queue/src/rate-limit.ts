import { getKvPool } from "./connection.js";

export type RateLimitResult = {
  allowed: boolean;
  /** Seconds until the next attempt is allowed (0 when allowed). */
  retryAfterSec: number;
  /** Hits left in the window. Absent when the limiter could not say (database unavailable). */
  remaining?: number;
  /** Seconds until the window resets. Absent when unknown. */
  resetSec?: number;
};

/**
 * Fixed-window counter: allows `limit` hits per `windowSec` for `key`.
 * One upsert creates the window, resets it once expired, and increments the
 * counter, so concurrent hits never over-count or leave a window without an end.
 * Fails open if the database is unavailable, so an outage never blocks writes.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSec: number,
): Promise<RateLimitResult> {
  try {
    const { rows } = await getKvPool().query<{ count: number; ttl: number }>(
      `INSERT INTO rate_limit (key, count, "expiresAt")
       VALUES ($1, 1, now() + make_interval(secs => $2))
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limit."expiresAt" <= now() THEN 1 ELSE rate_limit.count + 1 END,
         "expiresAt" = CASE WHEN rate_limit."expiresAt" <= now() THEN EXCLUDED."expiresAt" ELSE rate_limit."expiresAt" END
       RETURNING count, GREATEST(ceil(extract(epoch FROM "expiresAt" - now())), 1)::int AS ttl`,
      [key, windowSec],
    );
    const row = rows[0];
    if (!row) return { allowed: true, retryAfterSec: 0 };
    if (row.count <= limit) {
      return { allowed: true, retryAfterSec: 0, remaining: limit - row.count, resetSec: row.ttl };
    }
    return { allowed: false, retryAfterSec: row.ttl, remaining: 0, resetSec: row.ttl };
  } catch {
    return { allowed: true, retryAfterSec: 0 };
  }
}

/**
 * Checks a limit without counting a hit (consume it with `consumeRateLimit`
 * once the action succeeded). Fails open.
 */
export async function peekRateLimit(key: string, limit: number): Promise<RateLimitResult> {
  try {
    const { rows } = await getKvPool().query<{ count: number; ttl: number }>(
      `SELECT count, GREATEST(ceil(extract(epoch FROM "expiresAt" - now())), 1)::int AS ttl
       FROM rate_limit WHERE key = $1 AND "expiresAt" > now()`,
      [key],
    );
    const row = rows[0];
    if (!row || row.count < limit) return { allowed: true, retryAfterSec: 0 };
    return { allowed: false, retryAfterSec: row.ttl };
  } catch {
    return { allowed: true, retryAfterSec: 0 };
  }
}

/** One hit per `ttlSec` for `key` (e.g. one payment reminder per friend per hour). */
export function consumeCooldown(key: string, ttlSec: number): Promise<RateLimitResult> {
  return consumeRateLimit(`cd:${key}`, 1, ttlSec);
}

/** Whether a cooldown for `key` is currently active, without starting one. */
export function peekCooldown(key: string): Promise<RateLimitResult> {
  return peekRateLimit(`cd:${key}`, 1);
}
