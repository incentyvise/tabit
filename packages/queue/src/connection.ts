import pg from "pg";
import type { PostgresPoolConfig } from "bullmq";

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

/**
 * Connection for BullMQ's PostgreSQL backend. Each Queue/Worker builds its own
 * small pool; workers also hold one LISTEN connection each, so DATABASE_URL
 * must be a direct (session) connection, not a transaction-mode pooler.
 * `migrate: true` creates or upgrades the `bullmq` schema on first connect
 * (serialized across processes by an advisory lock).
 */
export function getQueueConnection(): PostgresPoolConfig {
  return {
    connectionString: databaseUrl(),
    max: 3,
    migrate: true,
  };
}

let kvPool: pg.Pool | null = null;

/**
 * Small pool for rate limits and webhook marks. Fails fast: callers fail open,
 * so a slow or unreachable database must not add latency to every request.
 */
export function getKvPool(): pg.Pool {
  if (!kvPool) {
    kvPool = new pg.Pool({
      connectionString: databaseUrl(),
      max: 2,
      connectionTimeoutMillis: 1000,
      statement_timeout: 500,
      query_timeout: 1000,
      idleTimeoutMillis: 30_000,
    });
    kvPool.on("error", () => {
      // Idle client errors surface on the next query; avoid unhandled events.
    });
  }
  return kvPool;
}

/** Deletes expired rate-limit counters and sweeper hints. Returns rows removed. */
export async function pruneExpiredKv(): Promise<number> {
  const pool = getKvPool();
  const a = await pool.query(`DELETE FROM rate_limit WHERE "expiresAt" <= now()`);
  const b = await pool.query(`DELETE FROM webhook_announced WHERE "expiresAt" <= now()`);
  return (a.rowCount ?? 0) + (b.rowCount ?? 0);
}

/** Drops webhook "notified up to" marks not touched for `days` days (matches the old 7-day TTL). */
export async function pruneWebhookNotified(days = 7): Promise<number> {
  const r = await getKvPool().query(
    `DELETE FROM webhook_notified WHERE "updatedAt" < now() - make_interval(days => $1)`,
    [days],
  );
  return r.rowCount ?? 0;
}
