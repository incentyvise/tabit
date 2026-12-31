import { sql, type SQL } from "drizzle-orm";
import { personName, rows, UTC_NOW } from "./sql.js";

export type CheckFinding = {
  /** What to open: the expense, else the tab, else the person. */
  expenseId: string | null;
  tabId: string | null;
  userId: string | null;
  label: string;
  detail: string;
};

export type CheckResult = {
  id: string;
  title: string;
  /** What it means when something turns up. */
  why: string;
  severity: "error" | "warning";
  count: number;
  /** At most 25. */
  findings: CheckFinding[];
};

type Check = Pick<CheckResult, "id" | "title" | "why" | "severity"> & { query: SQL };

const EXPENSE = sql`e."id" AS "expenseId", e."tabId", NULL AS "userId", e."description" AS "label"`;

/** Each query returns the columns of a finding, one row per problem. */
const CHECKS: Check[] = [
  {
    id: "split-sum",
    title: "Splits that don’t add up",
    why: "The shares of an expense differ from its total, so the tab’s balances don’t cancel out.",
    severity: "error",
    query: sql`
      SELECT ${EXPENSE}, 'Total ' || e."amount" || ', shares ' || sum(s."amount") AS "detail"
        FROM "expense" e JOIN "expense_split" s ON s."expenseId" = e."id"
       WHERE e."deletedAt" IS NULL GROUP BY e."id" HAVING abs(sum(s."amount") - e."amount") > 0.005`,
  },
  {
    id: "no-splits",
    title: "Expenses without shares",
    why: "The payer is owed the whole amount and nobody owes it.",
    severity: "error",
    query: sql`
      SELECT ${EXPENSE}, 'Total ' || e."amount" AS "detail" FROM "expense" e
       WHERE e."deletedAt" IS NULL AND NOT EXISTS (SELECT 1 FROM "expense_split" s WHERE s."expenseId" = e."id")`,
  },
  {
    id: "no-payer",
    title: "Expenses without a payer",
    why: "The shares are owed to nobody.",
    severity: "error",
    query: sql`
      SELECT ${EXPENSE}, 'Total ' || e."amount" AS "detail" FROM "expense" e
       WHERE e."deletedAt" IS NULL AND e."paidById" IS NULL AND e."paidByParticipantId" IS NULL`,
  },
  {
    id: "merged-reference",
    title: "Entries still on a merged person",
    why: "A placeholder was merged into a member, but this entry still points at the placeholder.",
    severity: "error",
    query: sql`
      SELECT DISTINCT ${EXPENSE}, p."displayName" || ' was merged' AS "detail"
        FROM "expense" e
        LEFT JOIN "expense_split" s ON s."expenseId" = e."id"
        JOIN "tab_participant" p ON p."id" IN (e."paidByParticipantId", s."participantId") AND p."mergedAt" IS NOT NULL
       WHERE e."deletedAt" IS NULL`,
  },
  {
    id: "currency-mismatch",
    title: "Same currency, different amounts",
    why: "The expense is in the tab’s own currency, yet the entered and the counted amount differ.",
    severity: "error",
    query: sql`
      SELECT ${EXPENSE}, 'Entered ' || e."originalAmount" || ', counted ' || e."amount" AS "detail"
        FROM "expense" e JOIN "tab" t ON t."id" = e."tabId"
       WHERE e."deletedAt" IS NULL AND e."currency" = t."currency" AND e."amount" <> e."originalAmount"`,
  },
  {
    id: "self-payment",
    title: "Payments to oneself",
    why: "Payer and receiver are the same person, so the payment settles nothing.",
    severity: "error",
    query: sql`
      SELECT NULL AS "expenseId", s."tabId", s."fromUserId" AS "userId", t."name" AS "label", 'Paid ' || s."amount" AS "detail"
        FROM "settlement" s JOIN "tab" t ON t."id" = s."tabId"
       WHERE s."fromUserId" = s."toUserId" OR s."fromParticipantId" = s."toParticipantId"`,
  },
  {
    id: "direct-people",
    title: "Friend tabs without two people",
    why: "A tab between two friends should have exactly two people in it.",
    severity: "error",
    query: sql`
      SELECT NULL AS "expenseId", t."id" AS "tabId", NULL AS "userId", t."name" AS "label", count(m."userId") || ' people' AS "detail"
        FROM "tab" t LEFT JOIN "tab_member" m ON m."tabId" = t."id"
       WHERE t."isDirect" GROUP BY t."id" HAVING count(m."userId") <> 2`,
  },
  {
    id: "empty-tab",
    title: "Groups nobody is in",
    why: "No member is left, so nobody can open the tab.",
    severity: "warning",
    query: sql`
      SELECT NULL AS "expenseId", t."id" AS "tabId", NULL AS "userId", t."name" AS "label", 'No members' AS "detail"
        FROM "tab" t WHERE NOT t."isDirect" AND NOT EXISTS (SELECT 1 FROM "tab_member" m WHERE m."tabId" = t."id")`,
  },
  {
    id: "member-participant",
    title: "Members missing from the ledger",
    why: "The member has no ledger row in the tab yet. Opening the tab in the app adds it.",
    severity: "warning",
    query: sql`
      SELECT NULL AS "expenseId", m."tabId", m."userId", t."name" AS "label", ${personName("u")} AS "detail"
        FROM "tab_member" m JOIN "tab" t ON t."id" = m."tabId" JOIN "user" u ON u."id" = m."userId"
       WHERE NOT EXISTS (SELECT 1 FROM "tab_participant" p WHERE p."tabId" = m."tabId" AND p."userId" = m."userId")`,
  },
  {
    id: "dates",
    title: "Unlikely dates",
    why: "Dated before 2000 or more than a year ahead, usually a typing or import mistake.",
    severity: "warning",
    query: sql`
      SELECT ${EXPENSE}, to_char(e."expenseDate", 'YYYY-MM-DD') AS "detail" FROM "expense" e
       WHERE e."deletedAt" IS NULL
         AND (e."expenseDate" < '2000-01-01' OR e."expenseDate" > ${UTC_NOW} + interval '1 year')`,
  },
];

export const checks = async (): Promise<CheckResult[]> => {
  const results: CheckResult[] = [];
  // One at a time: each reads whole tables, and nobody is waiting on a live page.
  for (const { query, ...check } of CHECKS) {
    const found = await rows<CheckFinding & { total: number }>(sql`
      SELECT x.*, (count(*) OVER ())::int AS "total" FROM (${query}) x LIMIT 25
    `);
    results.push({
      ...check,
      count: found[0]?.total ?? 0,
      findings: found.map(({ total: _, ...f }) => f),
    });
  }
  return results;
};
