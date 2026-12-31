import { simplifyDebts } from "shared";
import { sql, type SQL } from "drizzle-orm";
import { and, like, one, orderBy, personName, rows, tabName, type Paged, type SortDir, utc } from "./sql.js";

export type WriteVia = "app" | "mcp" | "recurring";

export type AdminExpenseListItem = {
  id: string;
  tabId: string;
  tabName: string;
  description: string;
  /** In the tab's currency. */
  amount: number;
  /** As entered, in `currency`. */
  originalAmount: number;
  currency: string;
  tabCurrency: string;
  splitType: string;
  expenseDate: Date;
  createdAt: Date;
  deletedAt: Date | null;
  recurringRuleId: string | null;
  source: string | null;
  sourceClientName: string | null;
  paidByName: string | null;
  paidByUserId: string | null;
};

export type ExpenseFilters = {
  search?: string;
  tabId?: string;
  userId?: string;
  currency?: string;
  splitType?: string;
  via?: WriteVia;
  deleted?: "exclude" | "include" | "only";
  minAmount?: number;
  maxAmount?: number;
  /** Bounds on the date it was added, `to` exclusive. */
  from?: Date;
  to?: Date;
  sort?: "createdAt" | "expenseDate" | "amount";
  dir?: SortDir;
  limit: number;
  offset: number;
};

export type AdminSettlementListItem = {
  id: string;
  tabId: string;
  tabName: string;
  tabCurrency: string;
  amount: number;
  currency: string | null;
  originalAmount: number | null;
  settlementDate: Date;
  createdAt: Date;
  source: string | null;
  sourceClientName: string | null;
  fromName: string | null;
  fromUserId: string | null;
  toName: string | null;
  toUserId: string | null;
};

export type AdminAuditRow = {
  source: "expense" | "settlement" | "tab";
  id: string;
  action: string;
  tabId: string;
  tabName: string | null;
  tabCurrency: string | null;
  entityId: string;
  /** Description of the expense, when it still exists. */
  entityLabel: string | null;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  /** App that made the change, when it wasn't Tab itself. */
  clientName: string | null;
  at: Date;
  details: unknown;
};

/** Unified audit rows from expense_audit_log, settlement_audit_log and tab_event. */
const AUDIT_UNION = sql`
  SELECT 'expense' AS "source", a."id", a."action", a."tabId", a."expenseId" AS "entityId",
         a."performedById" AS "userId", a."performedAt" AS "at", a."changes" AS "details",
         a."sourceClientName" AS "clientName"
    FROM "expense_audit_log" a
  UNION ALL
  SELECT 'settlement', s."id", s."action", s."tabId", s."settlementId",
         s."performedById", s."performedAt", s."changes", s."sourceClientName"
    FROM "settlement_audit_log" s
  UNION ALL
  SELECT 'tab', e."id", e."type", e."tabId", e."tabId",
         e."performedByUserId", e."createdAt", e."payload", NULL
    FROM "tab_event" e
`;

function inList(ids: string[]): SQL {
  return sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );
}

/** Names behind participant and user ids of these tabs, to read audit details. */
async function peopleOfTabs(tabIds: string[]): Promise<Record<string, string>> {
  if (tabIds.length === 0) return {};
  const found = await rows<{ id: string; userId: string | null; name: string }>(sql`
    SELECT p."id", p."userId", coalesce(nullif(u."name", ''), u."username", p."displayName") AS "name"
      FROM "tab_participant" p LEFT JOIN "user" u ON u."id" = p."userId"
     WHERE p."tabId" IN (${inList(tabIds)})
  `);
  const names: Record<string, string> = {};
  for (const p of found) {
    names[p.id] = p.name;
    if (p.userId) names[p.userId] = p.name;
  }
  return names;
}

export type AdminBalance = {
  participantId: string;
  userId: string | null;
  kind: string;
  name: string;
  /** Tab currency. Positive: is owed. */
  amount: number;
};

/**
 * Net balance per person in these tabs. `tab.getBalancesForTab` fills in
 * missing ledger rows as it goes; looking at a tab here must not change it.
 */
async function balancesForTabs(tabIds: string[]): Promise<Map<string, AdminBalance[]>> {
  const byTab = new Map<string, AdminBalance[]>();
  if (tabIds.length === 0) return byTab;
  const ids = inList(tabIds);
  const found = await rows<AdminBalance & { tabId: string }>(sql`
    WITH entries AS (
      SELECT "tabId", "paidByParticipantId" AS "pid", "paidById" AS "uid", "amount" AS "amount"
        FROM "expense" WHERE "deletedAt" IS NULL AND "tabId" IN (${ids})
      UNION ALL
      SELECT e."tabId", s."participantId", s."userId", -s."amount"
        FROM "expense_split" s JOIN "expense" e ON e."id" = s."expenseId"
       WHERE e."deletedAt" IS NULL AND e."tabId" IN (${ids})
      UNION ALL
      SELECT "tabId", "fromParticipantId", "fromUserId", "amount" FROM "settlement" WHERE "tabId" IN (${ids})
      UNION ALL
      SELECT "tabId", "toParticipantId", "toUserId", -"amount" FROM "settlement" WHERE "tabId" IN (${ids})
    ), resolved AS (
      SELECT x."tabId", x."amount", x."uid", coalesce(p."mergedIntoParticipantId", p."id") AS "pid"
        FROM entries x
        LEFT JOIN "tab_participant" p
          ON p."tabId" = x."tabId"
         AND ((x."pid" IS NOT NULL AND p."id" = x."pid") OR (x."pid" IS NULL AND p."userId" = x."uid"))
    )
    SELECT r."tabId", coalesce(r."pid", r."uid", 'unknown') AS "participantId",
           coalesce(p."userId", CASE WHEN r."pid" IS NULL THEN r."uid" END) AS "userId",
           coalesce(p."kind", 'member') AS "kind",
           coalesce(nullif(u."name", ''), u."username", p."displayName", 'Unknown') AS "name",
           sum(r."amount")::float8 AS "amount"
      FROM resolved r
      LEFT JOIN "tab_participant" p ON p."id" = r."pid"
      LEFT JOIN "user" u ON u."id" = coalesce(p."userId", r."uid")
     GROUP BY 1, 2, 3, 4, 5
     ORDER BY 6 DESC
  `);
  for (const { tabId, ...b } of found) {
    const list = byTab.get(tabId) ?? [];
    list.push(b);
    byTab.set(tabId, list);
  }
  return byTab;
}

export const ledger = {
  balancesForTabs,

  /** Balances and who should pay whom in one tab. */
  balances: async (tabId: string, currency: string) => {
    const all = (await balancesForTabs([tabId])).get(tabId) ?? [];
    const { transfers, residualMinorUnits } = simplifyDebts(all, { currency });
    const name = new Map(all.map((b) => [b.participantId, b.name]));
    return {
      balances: all,
      transfers: transfers.map((t) => ({
        fromName: name.get(t.fromParticipantId) ?? "Unknown",
        toName: name.get(t.toParticipantId) ?? "Unknown",
        amount: t.amount,
      })),
      /** Not zero when the entries of the tab don't add up. */
      residualMinorUnits,
    };
  },

  listExpenses: async (opts: ExpenseFilters): Promise<Paged<AdminExpenseListItem>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(sql`(e."description" ILIKE ${q} OR e."id" = ${opts.search} OR t."name" ILIKE ${q})`);
    }
    if (opts.tabId) where.push(sql`e."tabId" = ${opts.tabId}`);
    if (opts.userId) {
      where.push(sql`(e."paidById" = ${opts.userId} OR EXISTS (
        SELECT 1 FROM "expense_split" sp WHERE sp."expenseId" = e."id" AND sp."userId" = ${opts.userId}))`);
    }
    if (opts.currency) where.push(sql`e."currency" = ${opts.currency}`);
    if (opts.splitType) where.push(sql`e."splitType" = ${opts.splitType}`);
    if (opts.via === "recurring") where.push(sql`e."recurringRuleId" IS NOT NULL`);
    if (opts.via === "mcp") where.push(sql`e."source" IS NOT NULL`);
    if (opts.via === "app") where.push(sql`e."source" IS NULL AND e."recurringRuleId" IS NULL`);
    if (opts.minAmount != null) where.push(sql`e."originalAmount" >= ${opts.minAmount}`);
    if (opts.maxAmount != null) where.push(sql`e."originalAmount" <= ${opts.maxAmount}`);
    if (opts.from) where.push(sql`e."createdAt" >= ${utc(opts.from)}`);
    if (opts.to) where.push(sql`e."createdAt" < ${utc(opts.to)}`);
    if (opts.deleted === "only") where.push(sql`e."deletedAt" IS NOT NULL`);
    else if (opts.deleted !== "include") where.push(sql`e."deletedAt" IS NULL`);

    const column = {
      createdAt: sql`e."createdAt"`,
      expenseDate: sql`e."expenseDate"`,
      amount: sql`e."originalAmount"`,
    }[opts.sort ?? "createdAt"];

    const [items, total] = await Promise.all([
      rows<AdminExpenseListItem>(sql`
        SELECT e."id", e."tabId", ${tabName("t")} AS "tabName", e."description",
               e."amount"::float8 AS "amount", e."originalAmount"::float8 AS "originalAmount",
               e."currency", t."currency" AS "tabCurrency", e."splitType", e."expenseDate", e."createdAt",
               e."deletedAt", e."recurringRuleId", e."source", e."sourceClientName",
               coalesce(e."paidById", p."userId") AS "paidByUserId",
               coalesce(nullif(u."name", ''), u."username", u."email", p."displayName") AS "paidByName"
          FROM "expense" e
          JOIN "tab" t ON t."id" = e."tabId"
          LEFT JOIN "tab_participant" p ON p."id" = e."paidByParticipantId"
          LEFT JOIN "user" u ON u."id" = coalesce(e."paidById", p."userId")
         WHERE ${and(where)}
         ORDER BY ${orderBy(column, opts.dir ?? "desc", sql`e."id"`)} LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`
        SELECT count(*)::int AS "total" FROM "expense" e JOIN "tab" t ON t."id" = e."tabId" WHERE ${and(where)}
      `),
    ]);
    return { items, total: total.total };
  },

  getExpense: async (expenseId: string) => {
    const [list, splits, history, reactions] = await Promise.all([
      rows<AdminExpenseListItem & { rulePostedFor: string | null }>(sql`
        SELECT e."id", e."tabId", ${tabName("t")} AS "tabName", e."description",
               e."amount"::float8 AS "amount", e."originalAmount"::float8 AS "originalAmount",
               e."currency", t."currency" AS "tabCurrency", e."splitType", e."expenseDate", e."createdAt",
               e."deletedAt", e."recurringRuleId", e."source", e."sourceClientName",
               coalesce(e."paidById", p."userId") AS "paidByUserId",
               coalesce(nullif(u."name", ''), u."username", u."email", p."displayName") AS "paidByName",
               (SELECT o."occurrenceKey" FROM "recurring_expense_occurrence" o
                 WHERE o."expenseId" = e."id" LIMIT 1) AS "rulePostedFor"
          FROM "expense" e
          JOIN "tab" t ON t."id" = e."tabId"
          LEFT JOIN "tab_participant" p ON p."id" = e."paidByParticipantId"
          LEFT JOIN "user" u ON u."id" = coalesce(e."paidById", p."userId")
         WHERE e."id" = ${expenseId}
      `),
      rows<{ id: string; amount: number; weight: number | null; name: string | null; userId: string | null }>(sql`
        SELECT sp."id", sp."amount"::float8 AS "amount", sp."weight"::float8 AS "weight",
               coalesce(sp."userId", p."userId") AS "userId",
               coalesce(nullif(u."name", ''), u."username", u."email", p."displayName") AS "name"
          FROM "expense_split" sp
          LEFT JOIN "tab_participant" p ON p."id" = sp."participantId"
          LEFT JOIN "user" u ON u."id" = coalesce(sp."userId", p."userId")
         WHERE sp."expenseId" = ${expenseId} ORDER BY sp."amount" DESC, sp."id"
      `),
      ledger.audit({ entityId: expenseId, limit: 200, offset: 0 }),
      rows<{ emoji: string; userId: string; name: string | null }>(sql`
        SELECT r."emoji", r."userId", ${personName("u")} AS "name"
          FROM "expense_reaction" r JOIN "user" u ON u."id" = r."userId"
         WHERE r."expenseId" = ${expenseId} ORDER BY r."createdAt"
      `),
    ]);
    const [expense] = list;
    if (!expense) return null;
    return { expense, splits, history, reactions };
  },

  listSettlements: async (opts: {
    search?: string;
    tabId?: string;
    userId?: string;
    currency?: string;
    via?: "app" | "mcp";
    from?: Date;
    to?: Date;
    sort?: "createdAt" | "settlementDate" | "amount";
    dir?: SortDir;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminSettlementListItem>> => {
    const where: SQL[] = [];
    if (opts.search) {
      const q = like(opts.search);
      where.push(sql`(s."id" = ${opts.search} OR t."name" ILIKE ${q}
        OR fu."name" ILIKE ${q} OR fu."email" ILIKE ${q} OR fp."displayName" ILIKE ${q}
        OR tu."name" ILIKE ${q} OR tu."email" ILIKE ${q} OR tp."displayName" ILIKE ${q})`);
    }
    if (opts.tabId) where.push(sql`s."tabId" = ${opts.tabId}`);
    if (opts.userId) where.push(sql`(s."fromUserId" = ${opts.userId} OR s."toUserId" = ${opts.userId})`);
    if (opts.currency) where.push(sql`coalesce(s."currency", t."currency") = ${opts.currency}`);
    if (opts.via === "mcp") where.push(sql`s."source" IS NOT NULL`);
    if (opts.via === "app") where.push(sql`s."source" IS NULL`);
    if (opts.from) where.push(sql`s."createdAt" >= ${utc(opts.from)}`);
    if (opts.to) where.push(sql`s."createdAt" < ${utc(opts.to)}`);
    const column = {
      createdAt: sql`s."createdAt"`,
      settlementDate: sql`s."settlementDate"`,
      amount: sql`coalesce(s."originalAmount", s."amount")`,
    }[opts.sort ?? "createdAt"];
    const from = sql`
      FROM "settlement" s
      JOIN "tab" t ON t."id" = s."tabId"
      LEFT JOIN "tab_participant" fp ON fp."id" = s."fromParticipantId"
      LEFT JOIN "tab_participant" tp ON tp."id" = s."toParticipantId"
      LEFT JOIN "user" fu ON fu."id" = coalesce(s."fromUserId", fp."userId")
      LEFT JOIN "user" tu ON tu."id" = coalesce(s."toUserId", tp."userId")
      WHERE ${and(where)}`;
    const [items, total] = await Promise.all([
      rows<AdminSettlementListItem>(sql`
        SELECT s."id", s."tabId", ${tabName("t")} AS "tabName", t."currency" AS "tabCurrency",
               s."amount"::float8 AS "amount", s."currency", s."originalAmount"::float8 AS "originalAmount",
               s."settlementDate", s."createdAt", s."source", s."sourceClientName",
               fu."id" AS "fromUserId", tu."id" AS "toUserId",
               coalesce(nullif(fu."name", ''), fu."username", fu."email", fp."displayName") AS "fromName",
               coalesce(nullif(tu."name", ''), tu."username", tu."email", tp."displayName") AS "toName"
        ${from}
        ORDER BY ${orderBy(column, opts.dir ?? "desc", sql`s."id"`)} LIMIT ${opts.limit} OFFSET ${opts.offset}
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" ${from}`),
    ]);
    return { items, total: total.total };
  },

  audit: async (opts: {
    source?: "expense" | "settlement" | "tab";
    action?: string;
    userId?: string;
    tabId?: string;
    entityId?: string;
    via?: "app" | "mcp";
    from?: Date;
    to?: Date;
    limit: number;
    offset: number;
  }): Promise<Paged<AdminAuditRow> & { people: Record<string, string> }> => {
    const where: SQL[] = [];
    if (opts.source) where.push(sql`x."source" = ${opts.source}`);
    if (opts.action) where.push(sql`x."action" = ${opts.action}`);
    if (opts.userId) where.push(sql`x."userId" = ${opts.userId}`);
    if (opts.tabId) where.push(sql`x."tabId" = ${opts.tabId}`);
    if (opts.entityId) where.push(sql`x."entityId" = ${opts.entityId}`);
    if (opts.via === "mcp") where.push(sql`x."clientName" IS NOT NULL`);
    if (opts.via === "app") where.push(sql`x."clientName" IS NULL`);
    if (opts.from) where.push(sql`x."at" >= ${utc(opts.from)}`);
    if (opts.to) where.push(sql`x."at" < ${utc(opts.to)}`);

    const [items, total] = await Promise.all([
      rows<AdminAuditRow>(sql`
        SELECT x.*, ${tabName("t")} AS "tabName", t."currency" AS "tabCurrency", ${personName("u")} AS "userName", u."email" AS "userEmail",
               e."description" AS "entityLabel"
          FROM (
            SELECT * FROM (${AUDIT_UNION}) x WHERE ${and(where)}
             ORDER BY x."at" DESC, x."id" DESC LIMIT ${opts.limit} OFFSET ${opts.offset}
          ) x
          LEFT JOIN "tab" t ON t."id" = x."tabId"
          LEFT JOIN "user" u ON u."id" = x."userId"
          LEFT JOIN "expense" e ON x."source" = 'expense' AND e."id" = x."entityId"
         ORDER BY x."at" DESC, x."id" DESC
      `),
      one<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM (${AUDIT_UNION}) x WHERE ${and(where)}`),
    ]);
    const people = await peopleOfTabs([...new Set(items.filter((i) => i.details).map((i) => i.tabId))]);
    return { items, total: total.total, people };
  },

  auditActions: () =>
    rows<{ source: string; action: string; count: number }>(sql`
      SELECT "source", "action", count(*)::int AS "count" FROM (${AUDIT_UNION}) x GROUP BY 1, 2 ORDER BY 3 DESC, 2
    `),

  /** Currencies in use, most used first, for filters. */
  currencies: () =>
    rows<{ currency: string; count: number }>(sql`
      SELECT "currency", count(*)::int AS "count" FROM (
        SELECT "currency" FROM "expense" UNION ALL SELECT "currency" FROM "tab"
      ) x GROUP BY 1 ORDER BY 2 DESC, 1
    `),
};
