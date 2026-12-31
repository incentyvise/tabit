import { sql } from "drizzle-orm";
import { describeOAuthClient } from "shared";
import { like, personName, rows, tabName } from "./sql.js";

export type AdminSearchHit = {
  kind: "user" | "tab" | "expense" | "app";
  id: string;
  title: string;
  subtitle: string | null;
  pictureId: string | null;
};

/** The best few matches of each kind. An exact id wins, then names that start with the text. */
export async function search(text: string): Promise<AdminSearchHit[]> {
  const q = like(text);
  const starts = q.slice(1);
  const [people, tabs, expenses, viaChild, clients] = await Promise.all([
    rows<AdminSearchHit>(sql`
      SELECT 'user' AS "kind", u."id", ${personName("u")} AS "title", u."email" AS "subtitle", pic."id" AS "pictureId"
        FROM "user" u LEFT JOIN "user_picture" pic ON pic."userId" = u."id"
       WHERE u."id" = ${text} OR u."email" ILIKE ${q} OR u."name" ILIKE ${q} OR u."username" ILIKE ${q}
       ORDER BY (u."id" = ${text}) DESC, (u."name" ILIKE ${starts} OR u."email" ILIKE ${starts} OR u."username" ILIKE ${starts}) DESC,
                u."createdAt" DESC LIMIT 6
    `),
    rows<AdminSearchHit>(sql`
      SELECT 'tab' AS "kind", t."id",
             CASE WHEN t."isDirect" THEN coalesce(m."names", t."name") ELSE t."name" END AS "title",
             CASE WHEN t."isDirect" THEN 'Friend tab' ELSE m."names" END AS "subtitle", NULL AS "pictureId"
        FROM "tab" t
        LEFT JOIN LATERAL (
          SELECT string_agg(${personName("u")}, ', ' ORDER BY ${personName("u")}) AS "names"
            FROM "tab_member" tm JOIN "user" u ON u."id" = tm."userId" WHERE tm."tabId" = t."id"
        ) m ON true
       WHERE t."id" = ${text} OR (NOT t."isDirect" AND t."name" ILIKE ${q})
       ORDER BY (t."id" = ${text}) DESC, (t."name" ILIKE ${starts}) DESC, t."createdAt" DESC LIMIT 6
    `),
    rows<AdminSearchHit>(sql`
      SELECT 'expense' AS "kind", e."id", e."description" AS "title",
             e."currency" || ' ' || e."originalAmount" || ' in ' || ${tabName("t")} AS "subtitle", NULL AS "pictureId"
        FROM "expense" e JOIN "tab" t ON t."id" = e."tabId"
       WHERE e."id" = ${text} OR e."description" ILIKE ${q}
       ORDER BY (e."id" = ${text}) DESC, e."createdAt" DESC LIMIT 6
    `),
    // Ids of things without a page of their own lead to their tab.
    rows<AdminSearchHit>(sql`
      SELECT 'tab' AS "kind", t."id", ${tabName("t")} AS "title", x."what" AS "subtitle", NULL AS "pictureId" FROM (
        SELECT "tabId", 'Holds this payment' AS "what" FROM "settlement" WHERE "id" = ${text}
        UNION ALL SELECT "tabId", 'Holds this repeating expense' FROM "recurring_expense_rule" WHERE "id" = ${text}
        UNION ALL SELECT "tabId", 'Holds this person' FROM "tab_participant" WHERE "id" = ${text}
      ) x JOIN "tab" t ON t."id" = x."tabId"
    `),
    rows<{ clientId: string; name: string | null; redirectUris: string[] }>(sql`
      SELECT "clientId", "name", "redirectUris" FROM "oauth_client"
       WHERE "clientId" = ${text} OR "name" ILIKE ${q}
       ORDER BY (SELECT count(*) FROM "oauth_consent" o WHERE o."clientId" = "oauth_client"."clientId") DESC, "clientId" LIMIT 4
    `),
  ]);
  return [
    ...people,
    ...tabs,
    ...viaChild,
    ...expenses,
    ...clients.map((c) => ({
      kind: "app" as const,
      id: c.clientId,
      title: describeOAuthClient(c).label,
      subtitle: "Connected app",
      pictureId: null,
    })),
  ];
}
