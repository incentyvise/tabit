import {
  changeLog,
  db,
  expense as expenseTable,
  expenseAuditLog,
  expenseSplit,
  settlement as settlementTable,
  settlementAuditLog,
  tab as tabTable,
  tabMember,
  tabParticipant as tabParticipantTable,
  user,
} from "db";
import { and, asc, eq, inArray, isNull, lte, max, ne, sql } from "drizzle-orm";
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
  personRef,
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
  type PersonRef,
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

type TabRow = { id: string; name: string; isDirect: boolean; currency: string; archivedAt: Date | null };

type TabItem = { currency: string; kind: "direct" | "group"; archived?: true };

function tabItem(t: TabRow): TabItem {
  return {
    currency: t.currency,
    kind: t.isDirect ? "direct" : "group",
    ...(t.archivedAt ? { archived: true as const } : {}),
  };
}

/** Several tabs in one query, by id. */
async function loadTabs(tabIds: string[]): Promise<Map<string, TabRow>> {
  if (tabIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: tabTable.id,
      name: tabTable.name,
      isDirect: tabTable.isDirect,
      currency: tabTable.currency,
      archivedAt: tabTable.archivedAt,
    })
    .from(tabTable)
    .where(inArray(tabTable.id, tabIds));
  return new Map(rows.map((r) => [r.id, r]));
}

async function loadTab(tabId: string): Promise<TabRow | null> {
  const [row] = await db
    .select({
      id: tabTable.id,
      name: tabTable.name,
      isDirect: tabTable.isDirect,
      currency: tabTable.currency,
      archivedAt: tabTable.archivedAt,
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
  createdAt: expenseTable.createdAt,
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
  createdAt: settlementTable.createdAt,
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
  /** Tabs: `archived` is only there for an archived one. */
  item?: LedgerItem | TabItem;
  /** What happened to the entity since the cursor: created (new to the caller), updated, or deleted. */
  op: "created" | "updated" | "deleted";
  /** When the latest change was written (RFC 3339, UTC). */
  occurredAt: string;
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


export type TabSummary = {
  id: string;
  name: string;
  kind: "group" | "direct";
  currency: string;
  memberCount: number;
  expenseCount: number;
  /** RFC 3339 instant of the newest expense or settlement; null for an empty tab. */
  lastActivity: string | null;
  balance: string;
  archived: boolean;
};

export type TabDetail = TabSummary & {
  members: Array<{
    participantId: string;
    name: string;
    isMe: boolean;
    kind: "member" | "placeholder";
    /** That person's net in this tab; positive = they are owed. */
    balance: string;
  }>;
};

export type ExpenseDetail = ExpenseItemWithCurrency & {
  tab: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
  createdBy: PersonRef | null;
  shares: Array<PersonRef & { amount: string }>;
  payers: Array<PersonRef & { amount: string }>;
};
type ExpenseItemWithCurrency = Extract<LedgerItem, { type: "expense" }> & { currency: string };

export type SettlementDetail = Extract<LedgerItem, { type: "settlement" }> & {
  currency: string;
  tab: { id: string; name: string };
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

function compareTabs(
  a: { createdAt: Date; id: string },
  b: { createdAt: Date; id: string },
): number {
  const d = b.createdAt.getTime() - a.createdAt.getTime();
  if (d !== 0) return d < 0 ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function encodeTabCursor(t: { createdAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify([t.createdAt.getTime(), t.id])).toString("base64url");
}

function decodeTabCursor(cursor: string): { createdAt: Date; id: string } | null {
  try {
    const v = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(v) && typeof v[0] === "number" && typeof v[1] === "string") {
      return { createdAt: new Date(v[0]), id: v[1] };
    }
  } catch {
    /* fall through */
  }
  return null;
}

/** Shares and payers of an expense, one row per person (merged participants combined), summing to the total. */
function expenseBreakdownDetailed(e: LedgerExpense, ctx: LedgerContext) {
  const shares = new Map<string, { ref: PersonRef; cents: number }>();
  for (const sp of e.splits) {
    const ref = personRef(ctx, sp.participantId, sp.userId);
    const key = ref.participantId ?? `user:${sp.userId ?? "?"}`;
    const row = shares.get(key) ?? { ref, cents: 0 };
    row.cents += toCents(sp.amount);
    shares.set(key, row);
  }
  const payer = personRef(ctx, e.paidByParticipantId, e.paidById);
  return {
    shares: [...shares.values()].map((r) => ({ ...r.ref, amount: formatMoney(r.cents, ctx.currency) })),
    payers: [{ ...payer, amount: formatMoney(toCents(e.amount), ctx.currency) }],
  };
}

/** What a 1:1 tab is called for the caller: the friend's name, else `@username`, else their email. */
function directTabName(friend: { name: string | null; username: string | null; email: string }): string {
  return friend.name?.trim() || (friend.username ? `@${friend.username}` : friend.email);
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
    /** Last day to include (inclusive). `balance` is still the balance now. */
    to?: string;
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

    let items = buildItems(expenses, settlements, ctx, input.from, input.to);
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
    const prunedThrough = await getPrunedThroughSeq();
    if (afterSeq < prunedThrough) {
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

    // An expense or settlement is `created` when this feed has never mentioned
    // it before the cursor, and the retained history reaches back to its
    // creation (so a missing earlier row means "new", not "pruned"). Anything
    // else is `updated`. This reads the log itself, not timestamps, so it holds
    // for rows written outside a request (imports, recurring expenses).
    const entityIds = [
      ...new Set(picked.filter((r) => r.entityType === "expense" || r.entityType === "settlement").map((r) => r.entityId)),
    ];
    const seenBefore = new Set<string>();
    if (entityIds.length > 0) {
      const earlier = await db
        .select({ type: changeLog.entityType, id: changeLog.entityId })
        .from(changeLog)
        .where(and(inArray(changeLog.entityId, entityIds), lte(changeLog.seq, afterSeq)));
      for (const e of earlier) seenBefore.add(`${e.type}:${e.id}`);
    }
    // Only entities older than the retention window can have lost their creation
    // row to pruning; those are updates, not creations.
    const historyStart = prunedThrough > 0 ? new Date(Date.now() - changeLogRetentionDays() * 86_400_000) : null;
    const wasCreatedInPage = (r: RawChange, createdAt: Date | undefined): boolean =>
      !!createdAt &&
      !seenBefore.has(`${r.entityType}:${r.entityId}`) &&
      (historyStart === null || createdAt.getTime() >= historyStart.getTime());

    const memberSet = new Set(memberTabs);
    const liveTabIds = [...new Set(picked.map((r) => r.tabId).filter((id) => memberSet.has(id)))];
    const tabs = await loadTabs(liveTabIds);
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
      const base = {
        seq: String(r.seq),
        tabId: r.tabId,
        entityType: r.entityType,
        entityId: r.entityId,
        occurredAt: r.createdAt.toISOString(),
      };
      if (r.op === "tab_deleted") {
        changes.push({ ...base, state: "deleted", op: "deleted" });
        continue;
      }
      if (r.entityType === "membership") {
        const left = r.op === "delete";
        const t = left ? undefined : tabs.get(r.tabId);
        changes.push({
          ...base,
          state: left ? "left" : "joined",
          op: left ? "deleted" : "created",
          ...(t ? { item: tabItem(t) } : {}),
        });
        continue;
      }
      const ctx = ctxFor(r.tabId);
      if (!ctx) {
        // The tab is gone, or the caller lost access since: nothing to show.
        changes.push({ ...base, state: "deleted", op: "deleted" });
        continue;
      }
      if (r.entityType === "tab") {
        const t = tabs.get(r.tabId)!;
        changes.push({
          ...base,
          state: "present",
          op: "updated",
          item: tabItem(t),
        });
      } else if (r.entityType === "expense") {
        const e = expenseById.get(r.entityId);
        if (!e || e.deletedAt || e.tabId !== r.tabId) changes.push({ ...base, state: "deleted", op: "deleted" });
        else if (!expenseInvolvesMe(e, ctx)) changes.push({ ...base, state: "not_involved", op: "deleted" });
        else {
          changes.push({
            ...base,
            state: "present",
            op: wasCreatedInPage(r, e.createdAt) ? "created" : "updated",
            item: expenseItem(e, ctx),
          });
        }
      } else {
        const s = settlementById.get(r.entityId);
        if (!s || s.tabId !== r.tabId) changes.push({ ...base, state: "deleted", op: "deleted" });
        else if (!settlementInvolvesMe(s, ctx)) changes.push({ ...base, state: "not_involved", op: "deleted" });
        else {
          changes.push({
            ...base,
            state: "present",
            op: wasCreatedInPage(r, s.createdAt) ? "created" : "updated",
            item: settlementItem(s, ctx),
          });
        }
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

  /** The caller's tabs, newest first, for `GET /api/v1/tabs`. */
  listTabs: async (input: {
    userId: string;
    includeDirect: boolean;
    /** Only archived tabs, or only the others. Both when absent. */
    archived?: boolean;
    limit: number;
    cursor?: string;
    timeZone: string | null;
  }): Promise<{ items: TabSummary[]; nextCursor: string | null }> => {
    const after = input.cursor ? decodeTabCursor(input.cursor) : null;
    if (input.cursor && !after) throw new LedgerSyncError("invalid_cursor", "That cursor is not valid.");

    const [groups, directs] = await Promise.all([
      tab.getTabsForUser(input.userId, {
        includeDirect: false,
        includeBalance: true,
        includeMemberIds: true,
        includeLastExpenseDate: true,
        includeExpenseCount: true,
      }),
      input.includeDirect ? tab.getDirectTabsForUser(input.userId) : Promise.resolve([]),
    ]);
    const all: Array<TabSummary & { createdAt: Date }> = [
      ...groups.map((t) => ({
        id: t.id,
        name: t.name,
        kind: "group" as const,
        currency: t.currency,
        memberCount: t.memberUserIds?.length ?? 0,
        expenseCount: t.expenseCount ?? 0,
        lastActivity: t.lastExpenseDate ? t.lastExpenseDate.toISOString() : null,
        balance: formatMoney(toCents(t.balance ?? 0), t.currency),
        archived: t.archivedAt !== null,
        createdAt: t.createdAt,
      })),
      ...directs.map((t) => ({
        id: t.id,
        name: directTabName(t.friend),
        kind: "direct" as const,
        currency: t.currency,
        memberCount: 2,
        expenseCount: t.expenseCount,
        lastActivity: t.lastExpenseDate ? t.lastExpenseDate.toISOString() : null,
        balance: formatMoney(toCents(t.balance), t.currency),
        archived: false,
        createdAt: t.createdAt,
      })),
    ]
      .filter((t) => input.archived === undefined || t.archived === input.archived)
      .sort(compareTabs);
    const rest = after ? all.filter((t) => compareTabs(t, after) > 0) : all;
    const page = rest.slice(0, input.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(({ createdAt: _createdAt, ...t }) => t),
      nextCursor: rest.length > input.limit && last ? encodeTabCursor(last) : null,
    };
  },

  /** One tab with its people and each person's balance. Null when the caller is not a member. */
  getTab: async (input: { userId: string; tabId: string }): Promise<TabDetail | null> => {
    const t = await loadTab(input.tabId);
    if (!t || !(await memberTabIds(input.userId)).includes(t.id)) return null;
    // Only this tab's own figures: no balances or counts for the caller's other tabs.
    const [balances, participants, [expenses], [settlements], [members], friend] = await Promise.all([
      tab.getBalancesForTab(t.id),
      loadParticipants([t.id]).then((m) => m.get(t.id) ?? []),
      db
        .select({ count: sql<number>`count(*)::int`, latest: max(expenseTable.createdAt) })
        .from(expenseTable)
        .where(and(eq(expenseTable.tabId, t.id), isNull(expenseTable.deletedAt))),
      db.select({ latest: max(settlementTable.createdAt) }).from(settlementTable).where(eq(settlementTable.tabId, t.id)),
      db.select({ count: sql<number>`count(*)::int` }).from(tabMember).where(eq(tabMember.tabId, t.id)),
      t.isDirect
        ? db
            .select({ name: user.name, username: user.username, email: user.email })
            .from(tabMember)
            .innerJoin(user, eq(tabMember.userId, user.id))
            .where(and(eq(tabMember.tabId, t.id), ne(tabMember.userId, input.userId)))
            .limit(1)
            .then((rows) => rows[0] ?? null)
        : Promise.resolve(null),
    ]);
    const latestAt = Math.max(
      expenses?.latest ? new Date(expenses.latest).getTime() : 0,
      settlements?.latest ? new Date(settlements.latest).getTime() : 0,
    );
    const ctx: LedgerContext = { me: input.userId, currency: t.currency, timeZone: null, participants };
    const mine = balances.find((b) => b.userId === input.userId);
    return {
      id: t.id,
      name: friend ? directTabName(friend) : t.name,
      kind: t.isDirect ? "direct" : "group",
      currency: t.currency,
      memberCount: members?.count ?? 0,
      expenseCount: expenses?.count ?? 0,
      lastActivity: latestAt ? new Date(latestAt).toISOString() : null,
      balance: formatMoney(toCents(mine?.amount ?? 0), t.currency),
      archived: t.archivedAt !== null,
      members: balances.map((b) => {
        const ref = personRef(ctx, b.participantId, b.userId);
        return {
          participantId: b.participantId,
          name: ref.name,
          isMe: ref.isMe,
          kind: b.kind === "member" ? ("member" as const) : ("placeholder" as const),
          balance: formatMoney(toCents(b.amount), t.currency),
        };
      }),
    };
  },

  /** Full detail of expenses the caller can see. Unknown, deleted and foreign ids are simply absent. */
  getExpenseDetails: async (input: {
    userId: string;
    expenseIds: string[];
    timeZone: string | null;
  }): Promise<ExpenseDetail[]> => {
    const ids = [...new Set(input.expenseIds)];
    if (ids.length === 0) return [];
    const rows = (await db.select(expenseCols).from(expenseTable).where(inArray(expenseTable.id, ids))).filter(
      (r) => !r.deletedAt,
    );
    if (rows.length === 0) return [];
    const memberOf = new Set(await memberTabIds(input.userId));
    const visible = rows.filter((r) => memberOf.has(r.tabId));
    if (visible.length === 0) return [];
    const tabIds = [...new Set(visible.map((r) => r.tabId))];
    const [expenses, participants, audit] = await Promise.all([
      attachSplits(visible),
      loadParticipants(tabIds),
      db
        .select({
          expenseId: expenseAuditLog.expenseId,
          action: expenseAuditLog.action,
          performedById: expenseAuditLog.performedById,
          performedAt: expenseAuditLog.performedAt,
        })
        .from(expenseAuditLog)
        .where(inArray(expenseAuditLog.expenseId, visible.map((r) => r.id)))
        .orderBy(asc(expenseAuditLog.performedAt)),
    ]);
    const tabs = await loadTabs(tabIds);
    const out: ExpenseDetail[] = [];
    for (const e of expenses) {
      const t = tabs.get(e.tabId);
      if (!t) continue;
      const ctx: LedgerContext = {
        me: input.userId,
        currency: t.currency,
        timeZone: input.timeZone,
        participants: participants.get(e.tabId) ?? [],
      };
      if (!expenseInvolvesMe(e, ctx)) continue;
      const item = expenseItem(e, ctx);
      const breakdown = expenseBreakdownDetailed(e, ctx);
      const trail = audit.filter((a) => a.expenseId === e.id);
      const created = trail.find((a) => a.action === "create");
      const edits = trail.filter((a) => a.action !== "delete");
      const updatedAt = new Date(
        Math.max(e.createdAt?.getTime() ?? 0, ...edits.map((a) => a.performedAt.getTime())),
      );
      out.push({
        ...item,
        currency: t.currency,
        tab: { id: t.id, name: t.name },
        createdAt: (e.createdAt ?? updatedAt).toISOString(),
        updatedAt: updatedAt.toISOString(),
        createdBy: created ? personRef(ctx, null, created.performedById) : null,
        shares: breakdown.shares,
        payers: breakdown.payers,
      });
    }
    return out;
  },

  /** One settlement the caller is a party to. Null when it does not exist or is not theirs to see. */
  getSettlementDetail: async (input: {
    userId: string;
    settlementId: string;
    timeZone: string | null;
  }): Promise<SettlementDetail | null> => {
    const [row] = await db
      .select(settlementCols)
      .from(settlementTable)
      .where(eq(settlementTable.id, input.settlementId))
      .limit(1);
    if (!row) return null;
    const t = await loadTab(row.tabId);
    if (!t || !(await memberTabIds(input.userId)).includes(t.id)) return null;
    const participants = (await loadParticipants([t.id])).get(t.id) ?? [];
    const ctx: LedgerContext = {
      me: input.userId,
      currency: t.currency,
      timeZone: input.timeZone,
      participants,
    };
    if (!settlementInvolvesMe(row, ctx)) return null;
    const item = settlementItem(row, ctx);
    const trail = await db
      .select({ action: settlementAuditLog.action, performedAt: settlementAuditLog.performedAt })
      .from(settlementAuditLog)
      .where(eq(settlementAuditLog.settlementId, row.id));
    const updatedAt = new Date(
      Math.max(row.createdAt?.getTime() ?? 0, ...trail.map((a) => a.performedAt.getTime())),
    );
    return {
      ...item,
      currency: t.currency,
      tab: { id: t.id, name: t.name },
      note: null,
      createdAt: (row.createdAt ?? updatedAt).toISOString(),
      updatedAt: updatedAt.toISOString(),
    };
  },
};
