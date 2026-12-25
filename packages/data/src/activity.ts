import {
  db,
  expense,
  expenseSplit,
  settlement,
  user,
  tab as tabTable,
  tabMember,
  tabEvent,
  tabParticipant,
} from "db";
import { and, desc, eq, inArray, ne, sql, or } from "drizzle-orm";
import { alias, unionAll } from "drizzle-orm/pg-core";
import { entrySearchConditions, searchWords } from "./search.js";
import { tab } from "./tab.js";

const splitParticipant = alias(tabParticipant, "split_participant");
const payerParticipant = alias(tabParticipant, "payer_participant");

/** Other member in a 1:1 direct tab (for "You split with …" copy). */
export type ActivityDirectOtherUser = {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
};

export type ActivityItem =
  | {
      type: "expense";
      id: string;
      tabId: string;
      tabName: string;
      tabCurrency: string;
      tabIsDirect: boolean;
      directOtherUser: ActivityDirectOtherUser | null;
      paidById: string | null;
      paidByParticipantId: string | null;
      paidByEmail: string;
      paidByName: string | null;
      paidByUsername: string | null;
      amount: number;
      /** ISO code for the amount entered (equals tabCurrency when no FX). */
      expenseCurrency: string;
      originalAmount: number;
      /** Viewing user's split share; null if they are not on this expense's split. */
      yourShare: number | null;
      description: string;
      expenseDate: Date;
      createdAt: Date;
      deletedAt: Date | null;
      /** MCP client name when added via an MCP client (e.g. "Claude"). */
      viaMcpClient: string | null;
    }
  | {
      type: "settlement";
      id: string;
      tabId: string;
      tabName: string;
      tabCurrency: string;
      tabIsDirect: boolean;
      directOtherUser: ActivityDirectOtherUser | null;
      fromUserId: string | null;
      fromUserEmail: string;
      fromUserName: string | null;
      fromUserUsername: string | null;
      toUserId: string | null;
      toUserEmail: string;
      toUserName: string | null;
      toUserUsername: string | null;
      amount: number;
      settlementCurrency: string | null;
      originalAmount: number | null;
      settlementDate: Date;
      createdAt: Date;
      viaMcpClient: string | null;
    }
  | {
      type: "placeholder_merge";
      id: string;
      tabId: string;
      tabName: string;
      tabCurrency: string;
      tabIsDirect: boolean;
      directOtherUser: ActivityDirectOtherUser | null;
      performedByUserId: string;
      performedByEmail: string;
      performedByName: string | null;
      performedByUsername: string | null;
      placeholderDisplayName: string;
      targetDisplayName: string;
      createdAt: Date;
    };

export type GetActivityForUserOptions = {
  limit?: number;
  offset?: number;
  /** Only entries that match every word (see entrySearchConditions). */
  search?: string;
};

export type GetActivityForUserResult = {
  items: ActivityItem[];
  total: number;
};

export const activity = {
  getForUser: async (
    userId: string,
    options?: GetActivityForUserOptions | number,
  ): Promise<GetActivityForUserResult | ActivityItem[]> => {
    const limit = typeof options === "number" ? options : options?.limit ?? 50;
    const offset = typeof options === "object" ? (options?.offset ?? 0) : 0;
    const paginate =
      typeof options === "object" &&
      options !== null &&
      options?.limit !== undefined;

    const tabs = await tab.getTabsForUser(userId, { includeDirect: true });
    const tabIds = tabs.map((t) => t.id);

    const tabRows =
      tabIds.length > 0
        ? await db
            .select({
              id: tabTable.id,
              name: tabTable.name,
              currency: tabTable.currency,
              isDirect: tabTable.isDirect,
            })
            .from(tabTable)
            .where(inArray(tabTable.id, tabIds))
        : [];

    const tabMap = Object.fromEntries(
      tabRows.map((t) => [
        t.id,
        { name: t.name, currency: t.currency, isDirect: t.isDirect },
      ]),
    );

    const directTabIds = tabRows.filter((t) => t.isDirect).map((t) => t.id);
    const directOtherByTabId = new Map<string, ActivityDirectOtherUser>();
    if (directTabIds.length > 0) {
      const others = await db
        .select({
          tabId: tabMember.tabId,
          id: user.id,
          email: user.email,
          name: user.name,
          username: user.username,
        })
        .from(tabMember)
        .innerJoin(user, eq(tabMember.userId, user.id))
        .where(
          and(inArray(tabMember.tabId, directTabIds), ne(tabMember.userId, userId)),
        );
      for (const row of others) {
        directOtherByTabId.set(row.tabId, {
          id: row.id,
          email: row.email,
          name: row.name,
          username: row.username,
        });
      }
    }

    if (tabIds.length === 0) {
      return paginate ? { items: [], total: 0 } : [];
    }

    const search = typeof options === "object" ? options.search : undefined;
    const words = searchWords(search ?? "");
    if (search !== undefined && words.length === 0) {
      return paginate ? { items: [], total: 0 } : [];
    }
    const match = entrySearchConditions(
      words,
      tabRows.map((t) => {
        const other = directOtherByTabId.get(t.id);
        return {
          id: t.id,
          text: t.isDirect ? `${other?.name ?? ""} ${other?.username ?? ""}` : t.name,
        };
      }),
    );
    const expenseWhere = and(inArray(expense.tabId, tabIds), match.expense);
    const settlementWhere = and(inArray(settlement.tabId, tabIds), match.settlement);
    const eventWhere = and(
      inArray(tabEvent.tabId, tabIds),
      eq(tabEvent.type, "placeholder_merged"),
      match.event,
    );

    const expenseUnion = db
      .select({
        kind: sql<string>`'expense'`.as("kind"),
        id: expense.id,
        sortAt: sql`${expense.expenseDate}`.as("sortAt"),
      })
      .from(expense)
      .where(expenseWhere);

    const settlementUnion = db
      .select({
        kind: sql<string>`'settlement'`.as("kind"),
        id: settlement.id,
        sortAt: sql`${settlement.settlementDate}`.as("sortAt"),
      })
      .from(settlement)
      .where(settlementWhere);

    const tabEventUnion =
      tabIds.length > 0
        ? db
            .select({
              kind: sql<string>`'placeholder_merge'`.as("kind"),
              id: tabEvent.id,
              sortAt: sql`${tabEvent.createdAt}`.as("sortAt"),
            })
            .from(tabEvent)
            .where(eventWhere)
        : null;

    const combined = tabEventUnion
      ? unionAll(unionAll(expenseUnion, settlementUnion), tabEventUnion)
      : unionAll(expenseUnion, settlementUnion);
    const orderedQuery = combined
      .orderBy(desc(sql`"sortAt"`), sql`"id"`)
      .limit(limit)
      .offset(offset);

    const [total, orderedRows] = await Promise.all([
      paginate
        ? Promise.all([
            db
              .select({ count: sql<number>`count(*)::int` })
              .from(expense)
              .where(expenseWhere),
            db
              .select({ count: sql<number>`count(*)::int` })
              .from(settlement)
              .where(settlementWhere),
            tabIds.length > 0
              ? db
                  .select({ count: sql<number>`count(*)::int` })
                  .from(tabEvent)
                  .where(eventWhere)
              : Promise.resolve([{ count: 0 }]),
          ]).then(([e, s, te]) => (e[0]?.count ?? 0) + (s[0]?.count ?? 0) + (te[0]?.count ?? 0))
        : Promise.resolve(0),
      orderedQuery,
    ]);

    const expenseIdsOrdered = orderedRows
      .filter((r) => r.kind === "expense")
      .map((r) => r.id);
    const settlementIdsOrdered = orderedRows
      .filter((r) => r.kind === "settlement")
      .map((r) => r.id);
    const mergeEventIdsOrdered = orderedRows
      .filter((r) => r.kind === "placeholder_merge")
      .map((r) => r.id);

    const expenses =
      expenseIdsOrdered.length > 0
        ? await db
            .select({
              id: expense.id,
              tabId: expense.tabId,
              paidById: expense.paidById,
              paidByParticipantId: expense.paidByParticipantId,
              amount: expense.amount,
              currency: expense.currency,
              originalAmount: expense.originalAmount,
              description: expense.description,
              expenseDate: expense.expenseDate,
              createdAt: expense.createdAt,
              deletedAt: expense.deletedAt,
              paidByEmail: sql<string>`coalesce(${user.email}, ${payerParticipant.displayName}, '')`.as(
                "paidByEmail",
              ),
              paidByName: sql<string | null>`coalesce(${user.name}, ${payerParticipant.displayName})`.as(
                "paidByName",
              ),
              paidByUsername: user.username,
              source: expense.source,
              sourceClientName: expense.sourceClientName,
            })
            .from(expense)
            .leftJoin(user, eq(expense.paidById, user.id))
            .leftJoin(
              payerParticipant,
              eq(expense.paidByParticipantId, payerParticipant.id),
            )
            .where(inArray(expense.id, expenseIdsOrdered))
        : [];

    const settlementRows =
      settlementIdsOrdered.length > 0
        ? await db
            .select()
            .from(settlement)
            .where(inArray(settlement.id, settlementIdsOrdered))
        : [];

    const mergeRows =
      mergeEventIdsOrdered.length > 0
        ? await db
            .select({
              id: tabEvent.id,
              tabId: tabEvent.tabId,
              payload: tabEvent.payload,
              createdAt: tabEvent.createdAt,
              performedByUserId: tabEvent.performedByUserId,
              performedByEmail: user.email,
              performedByName: user.name,
              performedByUsername: user.username,
            })
            .from(tabEvent)
            .innerJoin(user, eq(tabEvent.performedByUserId, user.id))
            .where(inArray(tabEvent.id, mergeEventIdsOrdered))
        : [];

    const expenseById = new Map(expenses.map((e) => [e.id, e]));
    const settlementById = new Map(settlementRows.map((s) => [s.id, s]));
    const mergeById = new Map(mergeRows.map((m) => [m.id, m]));

    const expenseIds = expenses.map((e) => e.id);
    const viewerShareByExpenseId = new Map<string, number>();
    if (expenseIds.length > 0) {
      const viewerSplits = await db
        .select({
          expenseId: expenseSplit.expenseId,
          amount: expenseSplit.amount,
        })
        .from(expenseSplit)
        .leftJoin(
          splitParticipant,
          eq(expenseSplit.participantId, splitParticipant.id),
        )
        .where(
          and(
            inArray(expenseSplit.expenseId, expenseIds),
            or(
              eq(expenseSplit.userId, userId),
              eq(splitParticipant.userId, userId),
            ),
          ),
        );
      for (const row of viewerSplits) {
        viewerShareByExpenseId.set(row.expenseId, Number(row.amount));
      }
    }

    const userIds = new Set<string>();
    const settlementParticipantIds = new Set<string>();
    for (const s of settlementRows) {
      if (s.fromUserId) userIds.add(s.fromUserId);
      if (s.toUserId) userIds.add(s.toUserId);
      if (s.fromParticipantId) settlementParticipantIds.add(s.fromParticipantId);
      if (s.toParticipantId) settlementParticipantIds.add(s.toParticipantId);
    }
    const users =
      userIds.size > 0
        ? await db
            .select({
              id: user.id,
              email: user.email,
              name: user.name,
              username: user.username,
            })
            .from(user)
            .where(inArray(user.id, Array.from(userIds)))
        : [];
    const userMap = Object.fromEntries(users.map((u) => [u.id, u]));

    const settlementParticipantMeta =
      settlementParticipantIds.size > 0
        ? await db
            .select({
              id: tabParticipant.id,
              displayName: tabParticipant.displayName,
            })
            .from(tabParticipant)
            .where(inArray(tabParticipant.id, [...settlementParticipantIds]))
        : [];
    const settlementPartMap = Object.fromEntries(
      settlementParticipantMeta.map((p) => [p.id, p]),
    );

    const items: ActivityItem[] = [];
    for (const row of orderedRows) {
      if (row.kind === "expense") {
        const e = expenseById.get(row.id);
        if (!e) continue;
        const tabInfo = tabMap[e.tabId];
        const isDirect = tabInfo?.isDirect ?? false;
        items.push({
          type: "expense",
          id: e.id,
          tabId: e.tabId,
          tabName: tabInfo?.name ?? "",
          tabCurrency: tabInfo?.currency ?? "USD",
          tabIsDirect: isDirect,
          directOtherUser: isDirect
            ? directOtherByTabId.get(e.tabId) ?? null
            : null,
          paidById: e.paidById,
          paidByParticipantId: e.paidByParticipantId ?? null,
          paidByEmail: e.paidByEmail,
          paidByName: e.paidByName,
          paidByUsername: e.paidByUsername,
          amount: Number(e.amount),
          expenseCurrency: e.currency,
          originalAmount: Number(e.originalAmount),
          yourShare: viewerShareByExpenseId.has(e.id)
            ? viewerShareByExpenseId.get(e.id)!
            : null,
          description: e.description,
          expenseDate: e.expenseDate,
          createdAt: e.createdAt,
          deletedAt: e.deletedAt ?? null,
          viaMcpClient: e.source === "mcp" ? (e.sourceClientName ?? "MCP client") : null,
        });
      } else if (row.kind === "settlement") {
        const s = settlementById.get(row.id);
        if (!s) continue;
        const tabInfo = tabMap[s.tabId];
        const isDirect = tabInfo?.isDirect ?? false;
        const fromU = s.fromUserId ? userMap[s.fromUserId] : undefined;
        const toU = s.toUserId ? userMap[s.toUserId] : undefined;
        const fromP = s.fromParticipantId
          ? settlementPartMap[s.fromParticipantId]
          : undefined;
        const toP = s.toParticipantId ? settlementPartMap[s.toParticipantId] : undefined;
        items.push({
          type: "settlement",
          id: s.id,
          tabId: s.tabId,
          tabName: tabInfo?.name ?? "",
          tabCurrency: tabInfo?.currency ?? "USD",
          tabIsDirect: isDirect,
          directOtherUser: isDirect
            ? directOtherByTabId.get(s.tabId) ?? null
            : null,
          fromUserId: s.fromUserId,
          fromUserEmail: fromU?.email ?? "",
          fromUserName: fromU?.name ?? fromP?.displayName ?? null,
          fromUserUsername: fromU?.username ?? null,
          toUserId: s.toUserId,
          toUserEmail: toU?.email ?? "",
          toUserName: toU?.name ?? toP?.displayName ?? null,
          toUserUsername: toU?.username ?? null,
          amount: Number(s.amount),
          settlementCurrency: s.currency ?? null,
          originalAmount:
            s.originalAmount != null ? Number(s.originalAmount) : null,
          settlementDate: s.settlementDate,
          createdAt: s.createdAt,
          viaMcpClient: s.source === "mcp" ? (s.sourceClientName ?? "MCP client") : null,
        });
      } else if (row.kind === "placeholder_merge") {
        const m = mergeById.get(row.id);
        if (!m) continue;
        const tabInfo = tabMap[m.tabId];
        const isDirect = tabInfo?.isDirect ?? false;
        const p = m.payload as {
          placeholderDisplayName?: string;
          targetDisplayName?: string;
        };
        items.push({
          type: "placeholder_merge",
          id: m.id,
          tabId: m.tabId,
          tabName: tabInfo?.name ?? "",
          tabCurrency: tabInfo?.currency ?? "USD",
          tabIsDirect: isDirect,
          directOtherUser: isDirect
            ? directOtherByTabId.get(m.tabId) ?? null
            : null,
          performedByUserId: m.performedByUserId,
          performedByEmail: m.performedByEmail,
          performedByName: m.performedByName,
          performedByUsername: m.performedByUsername,
          placeholderDisplayName: p.placeholderDisplayName ?? "Placeholder",
          targetDisplayName: p.targetDisplayName ?? "Member",
          createdAt: m.createdAt,
        });
      }
    }

    return paginate ? { items, total } : items;
  },
};
