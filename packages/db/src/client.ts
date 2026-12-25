import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema/index.js";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = drizzle(pool, { schema });

/**
 * A separate pool on the same database, for work that holds a connection for
 * a long time (such as a session advisory lock) and must not starve requests
 * that use `db`.
 */
export function createPool(config: PoolConfig = {}): Pool {
  return new Pool({ connectionString: process.env.DATABASE_URL, ...config });
}
