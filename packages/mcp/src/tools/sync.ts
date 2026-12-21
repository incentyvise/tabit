import { z } from "zod";
import { ledgerSync, LedgerSyncError } from "data";
import { ToolError } from "../context.js";
import { defineTool } from "../tool.js";

/**
 * Read API for clients that mirror a user's ledger (budgeting apps and the
 * like): a snapshot of one tab, a change feed since a cursor, and a live
 * "who owes what" for one expense. Names are for display in transit only;
 * clients are expected not to store them.
 */

const dateArg = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((v) => !Number.isNaN(new Date(`${v}T12:00:00Z`).getTime()), "Not a real date");

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof LedgerSyncError) {
      throw new ToolError(err.message, { code: err.code });
    }
    throw err;
  }
}

export const syncTools = [
  defineTool({
    name: "get_expense_breakdown",
    title: "Who owes what on an expense",
    description:
      "Returns one expense as the user may see it: description, date, total, tab currency, who paid, and each person's share (one row per person, merged placeholders resolved). Only for expenses in the user's tabs that involve them. Deleted or unknown expenses return code not_found; expenses that do not involve the user return code forbidden. Cheap and fast: meant to be called live, so clients do not need to store names.",
    scope: "read",
    input: z.object({ expenseId: z.string().min(1).describe("The expense id (from get_tab_ledger or get_changes).") }),
    async handler(args, ctx) {
      const out = await run(() =>
        ledgerSync.getExpenseBreakdown({
          userId: ctx.userId,
          expenseId: args.expenseId,
          timeZone: ctx.timeZone,
        }),
      );
      return { summary: `Breakdown of ${out.description}.`, data: out, structured: true };
    },
  }),

  defineTool({
    name: "get_tab_ledger",
    title: "Tab ledger snapshot",
    description:
      "Snapshot of one tab for syncing: the user's balance now (positive = they are owed), their balance before `from` (balanceAsOf), and every expense and settlement that involves them dated on or after `from`, oldest first, each with a content `version`. `cursor` is the position to pass to get_changes afterwards; use the cursor from the first page when paging with nextCursor/pageCursor. Money is decimal strings in the tab's currency; dates are YYYY-MM-DD in the user's timezone.",
    scope: "read",
    input: z.object({
      tabId: z.string().min(1).describe("The tab id."),
      from: dateArg.optional().describe("Only items dated on or after this day; also yields balanceAsOf."),
      limit: z.number().int().min(1).max(500).optional().describe("Items per page (default 200, max 500)."),
      pageCursor: z.string().optional().describe("The nextCursor from a previous page of this tool."),
    }),
    async handler(args, ctx) {
      const out = await run(() =>
        ledgerSync.getTabLedger({
          userId: ctx.userId,
          tabId: args.tabId,
          from: args.from,
          limit: args.limit,
          pageCursor: args.pageCursor,
          timeZone: ctx.timeZone,
        }),
      );
      return { summary: `${out.items.length} item(s) in ${out.tab.name}.`, data: out, structured: true };
    },
  }),

  defineTool({
    name: "get_changes",
    title: "Changes since a cursor",
    description:
      "What changed in the user's tabs since `cursor`, collapsed to one entry per expense/settlement in its current state: present (with the item), deleted, or not_involved (the entity no longer involves the user; treat like a deletion). Membership entries say joined or left; a deleted tab reports state deleted. `balances` has the user's current balance for every tab on the page. Without a cursor it returns no changes and a nextCursor for 'from now on'. A cursor older than the retained history returns code cursor_expired: re-read with get_tab_ledger. Keep calling while hasMore is true. Cursors are opaque.",
    scope: "read",
    input: z.object({
      cursor: z.string().optional().describe("Opaque cursor from get_tab_ledger or a previous get_changes."),
      tabIds: z.array(z.string()).max(200).optional().describe("Only these tabs."),
      limit: z.number().int().min(1).max(500).optional().describe("Max rows to scan (default 200, max 500)."),
    }),
    async handler(args, ctx) {
      const out = await run(() =>
        ledgerSync.getChanges({
          userId: ctx.userId,
          cursor: args.cursor,
          tabIds: args.tabIds,
          limit: args.limit,
          timeZone: ctx.timeZone,
        }),
      );
      return { summary: `${out.changes.length} change(s).`, data: out, structured: true };
    },
  }),
];
