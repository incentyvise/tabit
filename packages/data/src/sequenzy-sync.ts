import { db, sequenzySync as table } from "db";
import { sql, type SQL } from "drizzle-orm";

/**
 * Reads what the Sequenzy sync sends. Only a person's own profile, counts and
 * milestones: never amounts, descriptions, tab names or anyone else's details.
 */

/** A UTC time as Postgres prints it. Kept as text so no driver shifts its zone. */
export type SyncCutoff = string;

export type SyncUserRow = {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
  timezone: string | null;
  defaultCurrency: string | null;
  createdAt: Date;
  /** Raw `onboarding` preference. */
  onboarding: string | null;
  pushEnabled: boolean;
  groupTabs: number;
  friends: number;
  expensesAdded: number;
  /** YYYY-MM-DD */
  lastActiveOn: string | null;
  /** Null for someone never synced. */
  profileHash: string | null;
  /** The address last sent. Null when unknown. */
  sentEmail: string | null;
  eventsThrough: SyncCutoff | null;
};

export type SyncEventRow = { id: string; name: string; at: Date };

const utc = (text: string) => new Date(`${text.replace(" ", "T")}Z`);

async function rows<T>(query: SQL): Promise<T[]> {
  return (await db.execute(query)).rows as T[];
}

export const sequenzySync = {
  /** The time `hours` ago, by the database's clock. */
  cutoff: async (hours: number): Promise<SyncCutoff> => {
    const [row] = await rows<{ at: string }>(
      sql`SELECT ((now() AT TIME ZONE 'UTC') - make_interval(hours => ${hours}))::text AS "at"`,
    );
    return row!.at;
  },

  /** Everyone who signed up before the cutoff, except banned people and removed contacts. */
  listUsers: async (cutoff: SyncCutoff): Promise<SyncUserRow[]> => {
    const result = await rows<Omit<SyncUserRow, "createdAt"> & { createdAt: string }>(sql`
      SELECT u."id", u."email", u."name", u."username", u."timezone", u."defaultCurrency",
             u."createdAt"::text AS "createdAt",
             p."value" AS "onboarding",
             EXISTS (SELECT 1 FROM "push_subscription" ps WHERE ps."userId" = u."id") AS "pushEnabled",
             coalesce(t."groupTabs", 0) AS "groupTabs",
             coalesce(t."friends", 0) AS "friends",
             coalesce(e."count", 0) AS "expensesAdded",
             s."lastActiveOn",
             y."profileHash",
             y."email" AS "sentEmail",
             y."eventsThrough"::text AS "eventsThrough"
        FROM "user" u
        LEFT JOIN "sequenzy_sync" y ON y."userId" = u."id"
        LEFT JOIN "user_preference" p ON p."userId" = u."id" AND p."key" = 'onboarding'
        LEFT JOIN (
          SELECT m."userId",
                 count(*) FILTER (WHERE NOT t."isDirect")::int AS "groupTabs",
                 count(*) FILTER (WHERE t."isDirect")::int AS "friends"
            FROM "tab_member" m JOIN "tab" t ON t."id" = m."tabId"
           GROUP BY 1
        ) t ON t."userId" = u."id"
        LEFT JOIN (
          SELECT "performedById", count(*)::int AS "count"
            FROM "expense_audit_log" WHERE "action" = 'create' GROUP BY 1
        ) e ON e."performedById" = u."id"
        LEFT JOIN (
          SELECT "userId", max("updatedAt")::date::text AS "lastActiveOn"
            FROM "session" WHERE "impersonatedBy" IS NULL GROUP BY 1
        ) s ON s."userId" = u."id"
       WHERE u."createdAt" <= ${cutoff}::timestamp
         AND u."banned" IS NOT TRUE
         AND u."emailVerified"
         AND y."removedAt" IS NULL
       ORDER BY u."createdAt", u."id"
    `);
    return result.map((r) => ({ ...r, createdAt: utc(r.createdAt) }));
  },

  /** Milestones after the last sync and up to the cutoff, oldest first. */
  listEvents: async (
    userId: string,
    after: SyncCutoff | null,
    cutoff: SyncCutoff,
  ): Promise<SyncEventRow[]> => {
    const result = await rows<{ key: string; name: string; at: string }>(sql`
      WITH created AS (
        SELECT "performedAt", row_number() OVER (ORDER BY "performedAt", "id") AS n
          FROM "expense_audit_log"
         WHERE "performedById" = ${userId} AND "action" = 'create'
      ), events AS (
        SELECT '' AS "key", 'user.signed_up' AS "name", "createdAt" AS "at"
          FROM "user" WHERE "id" = ${userId}
        UNION ALL
        SELECT t."id",
               CASE WHEN t."isDirect" THEN 'friend.added'
                    WHEN m."role" = 'owner' THEN 'tab.created'
                    ELSE 'tab.joined' END,
               CASE WHEN t."isDirect" OR m."role" = 'owner' THEN t."createdAt"
                    ELSE coalesce(p."createdAt", t."createdAt") END
          FROM "tab_member" m
          JOIN "tab" t ON t."id" = m."tabId"
          LEFT JOIN "tab_participant" p ON p."tabId" = m."tabId" AND p."userId" = m."userId"
         WHERE m."userId" = ${userId}
        UNION ALL
        SELECT '', CASE n WHEN 1 THEN 'expense.first_created' ELSE 'expense.fifth_created' END, "performedAt"
          FROM created WHERE n IN (1, 5)
        UNION ALL
        SELECT "settlementId", 'settlement.recorded', "performedAt"
          FROM "settlement_audit_log"
         WHERE "performedById" = ${userId} AND "action" = 'create'
      )
      SELECT md5(${userId} || ':' || "key") AS "key", "name", "at"::text AS "at"
        FROM events
       WHERE "at" <= ${cutoff}::timestamp
         AND (${after}::timestamp IS NULL OR "at" > ${after}::timestamp)
       ORDER BY "at", "name", "key"
    `);
    // Hashed, so our own ids stay here but the same event always gets the same id.
    return result.map((r) => ({ id: `${r.name}:${r.key}`, name: r.name, at: utc(r.at) }));
  },

  saveProfile: async (userId: string, profileHash: string, email: string): Promise<void> => {
    await db
      .insert(table)
      .values({ userId, profileHash, email })
      .onConflictDoUpdate({ target: table.userId, set: { profileHash, email, updatedAt: sql`now()` } });
  },

  saveEventsThrough: async (userId: string, cutoff: SyncCutoff): Promise<void> => {
    await db
      .update(table)
      .set({ eventsThrough: sql`${cutoff}::timestamp`, updatedAt: sql`now()` })
      .where(sql`${table.userId} = ${userId}`);
  },

  markRemoved: async (userId: string): Promise<void> => {
    await db
      .update(table)
      .set({ removedAt: sql`now()`, updatedAt: sql`now()` })
      .where(sql`${table.userId} = ${userId}`);
  },
};
