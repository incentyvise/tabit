import { adminAction, db } from "db";
import { sql, type SQL } from "drizzle-orm";
import { and, like, one, rows, utc, type Paged } from "./sql.js";

export type AdminActionRow = {
  id: string;
  adminUserId: string;
  adminEmail: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  details: Record<string, unknown> | null;
  createdAt: Date;
};

export const log = {
  /** Records something an admin did. */
  record: async (entry: {
    adminUserId: string;
    adminEmail: string;
    action: string;
    targetType?: string;
    targetId?: string;
    targetLabel?: string | null;
    details?: Record<string, unknown>;
  }): Promise<void> => {
    await db.insert(adminAction).values(entry);
  },

  list: async (opts: {
    search?: string;
    action?: string;
    targetType?: string;
    targetId?: string;
    from?: Date;
    to?: Date;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminActionRow>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(
        sql`("adminEmail" ILIKE ${q} OR "targetLabel" ILIKE ${q} OR "targetId" = ${opts.search} OR "details"->>'reason' ILIKE ${q} OR "details"->>'note' ILIKE ${q})`,
      );
    }
    if (opts.action) where.push(sql`"action" = ${opts.action}`);
    if (opts.targetType) where.push(sql`"targetType" = ${opts.targetType}`);
    if (opts.targetId) where.push(sql`"targetId" = ${opts.targetId}`);
    if (opts.from) where.push(sql`"createdAt" >= ${utc(opts.from)}`);
    if (opts.to) where.push(sql`"createdAt" < ${utc(opts.to)}`);
    const [items, total] = await Promise.all([
      rows<AdminActionRow>(sql`
        SELECT * FROM "admin_action" WHERE ${and(where)}
         ORDER BY "createdAt" DESC, "id" DESC LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM "admin_action" WHERE ${and(where)}`),
    ]);
    return { items, total: total.total };
  },

  actions: () =>
    rows<{ action: string; count: number }>(sql`
      SELECT "action", count(*)::int AS "count" FROM "admin_action" GROUP BY 1 ORDER BY 2 DESC, 1
    `),

  deleteNote: async (id: string): Promise<AdminActionRow | null> => {
    const [row] = await rows<AdminActionRow>(sql`
      DELETE FROM "admin_action" WHERE "id" = ${id} AND "action" = 'note' RETURNING *
    `);
    return row ?? null;
  },
};
