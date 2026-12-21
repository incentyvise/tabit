import {
  db,
  expense as expenseTable,
  expenseSplit,
  settlement as settlementTable,
  tab as tabTable,
  tabMember,
  tabParticipant as tabParticipantTable,
  user,
} from "db";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { tab } from "./tab.js";
import {
  changeLogRetentionDays,
  getPrunedThroughSeq,
  getSafeHeadSeq,
  listChangesForUser,
  type RawChange,
} from "./change-log.js";
import {
  buildItems,
  computeBalanceCents,
  decodePageCursor,
  encodePageCursor,
  expenseBreakdown,
  expenseInvolvesMe,
  expenseItem,
  formatMoney,
  settlementInvolvesMe,
  settlementItem,
  toCents,
  compareItems,
  type ExpenseBreakdown,
  type LedgerContext,
  type LedgerExpense,
  type LedgerItem,
  type LedgerParticipant,
  type LedgerSettlement,
} from "./ledger-calc.js";

export type LedgerSyncErrorCode =
  | "not_found"
  | "forbidden"
  | "cursor_expired"
  | "invalid_cursor";

/** A failure the caller can act on; the MCP layer turns it into an error result with `code`. */
export class LedgerSyncError extends Error {
  constructor(
    readonly code: LedgerSyncErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LedgerSyncError";
  }
}

type TabRow = { id: string; name: string; isDirect: boolean; currency: string };

async function loadTab(tabId: string): Promise<TabRow | null> {
  const [row] = await db
    .select({
      id: tabTable.id,
      name: tabTable.name,
      isDirect: tabTable.isDirect,
      currency: tabTable.currency,
    })
    .from(tabTable)
    .where(eq(tabTable.id, tabId))
    .limit(1);
  return row ?? null;
}

async function memberTabIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ tabId: tabMember.tabId })
    .from(tabMember)
    .where(eq(tabMember.userId, userId));
  return rows.map((r) => r.tabId);
}

async function loadParticipants(tabIds: string[]): Promise<Map<string, LedgerParticipant[]>> {
  const out = new Map<string, LedgerParticipant[]>();
  if (tabIds.length === 0) return out;
  const rows = await db
    .select({
      id: tabParticipantTable.id,
      tabId: tabParticipantTable.tabId,
      kind: tabParticipantTable.kind,
      userId: tabParticipantTable.userId,
      displayName: tabParticipantTable.displayName,
      mergedIntoParticipantId: tabParticipantTable.mergedIntoParticipantId,
      userName: user.name,
      username: user.username,
    })
    .from(tabParticipantTable)
    .leftJoin(user, eq(tabParticipantTable.userId, user.id))
    .where(inArray(tabParticipantTable.tabId, tabIds));
  for (const r of rows) {
    const list = out.get(r.tabId) ?? [];
    list.push({
      id: r.id,
      kind: r.kind,
      userId: r.userId,
      mergedIntoParticipantId: r.mergedIntoParticipantId,
      name: r.userName?.trim() || (r.username ? `@${r.username}` : "") || r.displayName,
    });
    out.set(r.tabId, list);
  }
  return out;
}

const expenseCols = {
  id: expenseTable.id,
  tabId: expenseTable.tabId,
  paidById: expenseTable.paidById,
  paidByParticipantId: expenseTable.paidByParticipantId,
  amount: expenseTable.amount,
  description: expenseTable.description,
  splitType: expenseTable.splitType,
  expenseDate: expenseTable.expenseDate,
  deletedAt: expenseTable.deletedAt,
};

async function attachSplits(
  rows: Array<Omit<LedgerExpense, "splits">>,
): Promise<LedgerExpense[]> {
  if (rows.length === 0) return [];
  const splits = await db
    .select({
      expenseId: expenseSplit.expenseId,
      participantId: expenseSplit.participantId,
      userId: expenseSplit.userId,
      amount: expenseSplit.amount,
    })
    .from(expenseSplit)
    .where(
      inArray(
        expenseSplit.expenseId,
        rows.map((r) => r.id),
      ),
    );
  const byExpense = new Map<string, LedgerExpense["splits"]>();
  for (const s of splits) {
    const list = byExpense.get(s.expenseId) ?? [];
    list.push({ participantId: s.participantId, userId: s.userId, amount: s.amount });
    byExpense.set(s.expenseId, list);
  }
  return rows.map((r) => ({ ...r, splits: byExpense.get(r.id) ?? [] }));
}

const settlementCols = {
  id: settlementTable.id,
  tabId: settlementTable.tabId,
  fromUserId: settlementTable.fromUserId,
  toUserId: settlementTable.toUserId,
  fromParticipantId: settlementTable.fromParticipantId,
  toParticipantId: settlementTable.toParticipantId,
  amount: settlementTable.amount,
  settlementDate: settlementTable.settlementDate,
};

function clampLimit(limit: number | undefined, fallback: number, max: number): number {
  const n = Math.floor(limit ?? fallback);
  return Math.min(Math.max(n, 1), max);
}

/** The caller's balance in a tab, exactly as `getBalancesForTab` reports it, as a decimal string. */
async function currentBalance(tabId: string, userId: string, currency: string): Promise<string> {
  const balances = await tab.getBalancesForTab(tabId);
  const mine = balances.find((b) => b.userId === userId);
  return formatMoney(toCents(mine?.amount ?? 0), currency);
}

export type TabLedger = {
  tab: { id: string; name: string; kind: "direct" | "group"; currency: string };
  balance: string;
  balanceAsOf?: { date: string; amount: string };
  cursor: string;
  items: LedgerItem[];
  nextCursor?: string;
};

export type ChangeEntry = {
  seq: string;
  tabId: string;
  entityType: "expense" | "settlement" | "tab" | "membership";
  entityId: string;
  state: "present" | "deleted" | "not_involved" | "joined" | "left";
  item?: LedgerItem | { currency: string; kind: "direct" | "group" };
};

export type ChangesPage = {
  changes: ChangeEntry[];
  balances: Record<string, string>;
  nextCursor: string;
  hasMore: boolean;
};

function parseCursor(cursor: string): number {
  if (!/^\d{1,18}$/.test(cursor)) {
    throw new LedgerSyncError("invalid_cursor", "That cursor is not valid. Re-read with get_tab_ledger.");
  }
  return Number(cursor);
}

export const ledgerSync = {
  /**
   * One tab as the caller sees it: balance now, balance before `from`, and
   * every involved expense and settlement from `from`, plus a change cursor.
   * The cursor is read *before* the data, so anything that changes after it is
   * delivered again by `get_changes`.
   */
  getTabLedger: async (input: {
    userId: string;
    tabId: string;
    from?: string;
    timeZone: string | null;
    limit?: number;
    pageCursor?: string;
  }): Promise<TabLedger> => {
    const limit = clampLimit(input.limit, 200, 500);
    const after = input.pageCursor ? decodePageCursor(input.pageCursor) : null;
    if (input.pageCursor && !after) {
      throw new LedgerSyncError("invalid_cursor", "That page cursor is not valid.");
    }

    const cursor = String(await getSafeHeadSeq());

    const t = await loadTab(input.tabId);
    const isMember = t ? (await memberTabIds(input.userId)).includes(t.id) : false;
    if (!t || !isMember) throw new LedgerSyncError("not_found", "Tab not found.");

    const balance = await currentBalance(t.id, input.userId, t.currency);

    const participants = (await loadParticipants([t.id])).get(t.id) ?? [];
    const ctx: LedgerContext = {
      me: input.userId,
      currency: t.currency,
      timeZone: input.timeZone,
      participants,
    };
    const expenseRows = await db
      .select(expenseCols)
      .from(expenseTable)
      .where(and(eq(expenseTable.tabId, t.id), isNull(expenseTable.deletedAt)));
    const expenses = await attachSplits(expenseRows);
    const settlements: LedgerSettlement[] = await db
      .select(settlementCols)
      .from(settlementTable)
      .where(eq(settlementTable.tabId, t.id));

    let items = buildItems(expenses, settlements, ctx, input.from);
    if (after) {
      const [d, type, id] = after;
      items = items.filter(
        (it) => compareItems(it, { type, id, date: d } as LedgerItem) > 0,
      );
    }
    const page = items.slice(0, limit);
    const out: TabLedger = {
      tab: { id: t.id, name: t.name, kind: t.isDirect ? "direct" : "group", currency: t.currency },
      balance,
      cursor,
      items: page,
    };
    if (input.from !== undefined) {
      out.balanceAsOf = {
        date: input.from,
        amount: formatMoney(computeBalanceCents(expenses, settlements, ctx, input.from), t.currency),
      };
    }
    if (items.length > limit) out.nextCursor = encodePageCursor(page[page.length - 1]!);
    return out;
  },

  /** Changes since `cursor`, collapsed per entity and reported in their current state. */
  getChanges: async (input: {
    userId: string;
    cursor?: string;
    tabIds?: string[];
    limit?: number;
    timeZone: string | null;
  }): Promise<ChangesPage> => {
    const limit = clampLimit(input.limit, 200, 500);
    const safeHead = await getSafeHeadSeq();

    if (input.cursor === undefined) {
      return { changes: [], balances: {}, nextCursor: String(safeHead), hasMore: false };
    }
    const afterSeq = parseCursor(input.cursor);
    if (afterSeq < (await getPrunedThroughSeq())) {
      throw new LedgerSyncError(
        "cursor_expired",
        `That cursor is older than the retained change history (${changeLogRetentionDays()} days). Re-read with get_tab_ledger.`,
      );
    }

    const memberTabs = await memberTabIds(input.userId);
    const raw = await listChangesForUser({
      userId: input.userId,
      afterSeq,
      limit: limit + 1,
      tabIds: input.tabIds,
      memberTabIds: memberTabs,
    });
    const hasMore = raw.length > limit;
    const rows = hasMore ? raw.slice(0, limit) : raw;
    const lastSeq = rows.length > 0 ? rows[rows.length - 1]!.seq : afterSeq;
    // With more pages, never hand out a cursor past the settled head (a slow
    // transaction may still commit below it); fall back to lastSeq only when
    // that would make no progress.
    const settled = Math.min(lastSeq, safeHead);
    const nextSeq = hasMore ? (settled > afterSeq ? settled : lastSeq) : Math.max(afterSeq, safeHead);

    // Keep only the latest row per entity.
    const latest = new Map<string, RawChange>();
    for (const r of rows) latest.set(`${r.entityType}:${r.entityId}:${r.tabId}`, r);
    const picked = [...latest.values()].sort((a, b) => a.seq - b.seq);

    const memberSet = new Set(memberTabs);
    const liveTabIds = [...new Set(picked.map((r) => r.tabId).filter((id) => memberSet.has(id)))];
    const tabs = new Map<string, TabRow>();
    for (const id of liveTabIds) {
      const t = await loadTab(id);
      if (t) tabs.set(id, t);
    }
    const participants = await loadParticipants(liveTabIds);

    const expenseIds = picked.filter((r) => r.entityType === "expense").map((r) => r.entityId);
    const expenseRows =
      expenseIds.length > 0
        ? await db.select(expenseCols).from(expenseTable).where(inArray(expenseTable.id, expenseIds))
        : [];
    const expenseById = new Map((await attachSplits(expenseRows)).map((e) => [e.id, e]));
    const settlementIds = picked.filter((r) => r.entityType === "settlement").map((r) => r.entityId);
    const settlementRows =
      settlementIds.length > 0
        ? await db
            .select(settlementCols)
            .from(settlementTable)
            .where(inArray(settlementTable.id, settlementIds))
        : [];
    const settlementById = new Map<string, LedgerSettlement>(settlementRows.map((s) => [s.id, s]));

    const ctxFor = (tabId: string): LedgerContext | null => {
      const t = tabs.get(tabId);
      if (!t) return null;
      return {
        me: input.userId,
        currency: t.currency,
        timeZone: input.timeZone,
        participants: participants.get(tabId) ?? [],
      };
    };

    const changes: ChangeEntry[] = [];
    for (const r of picked) {
      const base = { seq: String(r.seq), tabId: r.tabId, entityType: r.entityType, entityId: r.entityId };
      if (r.op === "tab_deleted") {
        changes.push({ ...base, state: "deleted" });
        continue;
      }
      if (r.entityType === "membership") {
        changes.push({ ...base, state: r.op === "delete" ? "left" : "joined" });
        continue;
      }
      const ctx = ctxFor(r.tabId);
      if (!ctx) {
        // The tab is gone, or the caller lost access since: nothing to show.
        changes.push({ ...base, state: "deleted" });
        continue;
      }
      if (r.entityType === "tab") {
        const t = tabs.get(r.tabId)!;
        changes.push({
          ...base,
          state: "present",
          item: { currency: t.currency, kind: t.isDirect ? "direct" : "group" },
        });
      } else if (r.entityType === "expense") {
        const e = expenseById.get(r.entityId);
        if (!e || e.deletedAt || e.tabId !== r.tabId) changes.push({ ...base, state: "deleted" });
        else if (!expenseInvolvesMe(e, ctx)) changes.push({ ...base, state: "not_involved" });
        else changes.push({ ...base, state: "present", item: expenseItem(e, ctx) });
      } else {
        const s = settlementById.get(r.entityId);
        if (!s || s.tabId !== r.tabId) changes.push({ ...base, state: "deleted" });
        else if (!settlementInvolvesMe(s, ctx)) changes.push({ ...base, state: "not_involved" });
        else changes.push({ ...base, state: "present", item: settlementItem(s, ctx) });
      }
    }

    const balances: Record<string, string> = {};
    for (const id of liveTabIds) {
      const t = tabs.get(id);
      if (t) balances[id] = await currentBalance(id, input.userId, t.currency);
    }

    return { changes, balances, nextCursor: String(nextSeq), hasMore };
  },

  /** Who owes what on one expense. Only for expenses in the caller's tabs that involve them. */
  getExpenseBreakdown: async (input: {
    userId: string;
    expenseId: string;
    timeZone: string | null;
  }): Promise<ExpenseBreakdown & { tab: { id: string; name: string } }> => {
    const [row] = await db
      .select(expenseCols)
      .from(expenseTable)
      .where(eq(expenseTable.id, input.expenseId))
      .limit(1);
    if (!row || row.deletedAt) throw new LedgerSyncError("not_found", "Expense not found.");
    const t = await loadTab(row.tabId);
    const isMember = t ? (await memberTabIds(input.userId)).includes(t.id) : false;
    if (!t || !isMember) throw new LedgerSyncError("not_found", "Expense not found.");

    const [expense] = await attachSplits([row]);
    const participants = (await loadParticipants([t.id])).get(t.id) ?? [];
    const ctx: LedgerContext = {
      me: input.userId,
      currency: t.currency,
      timeZone: input.timeZone,
      participants,
    };
    if (!expenseInvolvesMe(expense!, ctx)) {
      throw new LedgerSyncError("forbidden", "That expense does not involve you.");
    }
    return { tab: { id: t.id, name: t.name }, ...expenseBreakdown(expense!, ctx) };
  },
};
