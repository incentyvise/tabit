import { sql, type SQL } from "drizzle-orm";
import { and, like, one, personName, rows, tabName, type Paged, UTC_NOW } from "./sql.js";

export type AdminInviteRow = {
  id: string;
  kind: "friend" | "tab" | "friendLink" | "tabLink";
  /** pending | accepted | rejected, or for links open | expired. */
  status: string;
  fromUserId: string;
  fromName: string | null;
  toUserId: string | null;
  toName: string | null;
  tabId: string | null;
  tabName: string | null;
  createdAt: Date;
  expiresAt: Date | null;
};

/** Link tokens are secrets, so they are never selected. */
const INVITES = sql`(
  SELECT r."id", 'friend' AS "kind", r."status", r."fromUserId", r."toUserId", NULL AS "tabId", r."createdAt", NULL::timestamp AS "expiresAt"
    FROM "friend_request" r
  UNION ALL
  SELECT r."id", 'tab', r."status", r."fromUserId", r."toUserId", r."tabId", r."createdAt", NULL FROM "tab_invite_request" r
  UNION ALL
  SELECT l."id", 'friendLink', CASE WHEN l."expiresAt" > ${UTC_NOW} THEN 'open' ELSE 'expired' END,
         l."userId", NULL, NULL, l."createdAt", l."expiresAt" FROM "pending_friend" l
  UNION ALL
  SELECT l."id", 'tabLink', CASE WHEN l."expiresAt" > ${UTC_NOW} THEN 'open' ELSE 'expired' END,
         l."createdByUserId", NULL, l."tabId", l."createdAt", l."expiresAt" FROM "pending_tab_invite" l
)`;

export const invites = {
  list: async (opts: {
    search?: string;
    kind?: AdminInviteRow["kind"];
    status?: string;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminInviteRow>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(sql`(f."name" ILIKE ${q} OR f."email" ILIKE ${q} OR o."name" ILIKE ${q} OR o."email" ILIKE ${q} OR t."name" ILIKE ${q})`);
    }
    if (opts.kind) where.push(sql`i."kind" = ${opts.kind}`);
    if (opts.status) where.push(sql`i."status" = ${opts.status}`);
    const from = sql`
      FROM ${INVITES} i
      JOIN "user" f ON f."id" = i."fromUserId"
      LEFT JOIN "user" o ON o."id" = i."toUserId"
      LEFT JOIN "tab" t ON t."id" = i."tabId"
      WHERE ${and(where)}`;
    const [items, total] = await Promise.all([
      rows<AdminInviteRow>(sql`
        SELECT i.*, ${personName("f")} AS "fromName", ${personName("o")} AS "toName", ${tabName("t")} AS "tabName" ${from}
         ORDER BY i."createdAt" DESC, i."id" LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" ${from}`),
    ]);
    return { items, total: total.total };
  },

  counts: () =>
    rows<{ kind: AdminInviteRow["kind"]; status: string; count: number }>(sql`
      SELECT "kind", "status", count(*)::int AS "count" FROM ${INVITES} i GROUP BY 1, 2
    `),
};
