import {
  db,
  changeLog,
  tab as tabTable,
  tabMember,
  tabParticipant as tabParticipantTable,
  expense as expenseTable,
  expenseSplit,
  settlement as settlementTable,
  tabTombstone,
  user,
} from "db";
import { eq, desc, inArray, and, sql, isNotNull, isNull, ne, notExists, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  ensureMemberParticipantsForTab,
  backfillLedgerParticipantIdsForTab,
  getParticipantIdForTabUser,
  listActiveParticipantsForTab,
} from "./tab-participant.js";
import { announceTabChanged, changeTransaction, recordChanges, type DbClient } from "./change-log.js";
import { debtsForUser, type TabDebt } from "./tab-debts.js";

export type TabWithBalance = {
  id: string;
  name: string;
  currency: string;
  createdAt: Date;
  /** Null unless an owner archived the tab. */
  archivedAt: Date | null;
  balance?: number;
  /** Every participant (members and placeholders) is at zero. Set with includeBalance. */
  isSettled?: boolean;
  /** Who owes the user, or is owed by them, in this tab. Set with includeDebts. */
  debts?: TabDebt[];
  memberUserIds?: string[];
  /** Latest non-deleted expense `createdAt` or settlement `createdAt`, whichever is newer. */
  lastExpenseDate?: Date | null;
  expenseCount?: number;
};

/** Balances are rounded to cents; treat anything under half a cent as zero. */
function isFullySettled(balances: Array<{ amount: number }>): boolean {
  return balances.every((b) => Math.abs(b.amount) < 0.005);
}

export type FriendTab = {
  id: string;
  currency: string;
  createdAt: Date;
  balance: number;
  expenseCount: number;
  /** Latest non-deleted expense `createdAt` or settlement `createdAt`, whichever is newer. */
  lastExpenseDate?: Date | null;
  friend: {
    id: string;
    email: string;
    name: string | null;
    username: string | null;
  };
};

/** Non-direct tabs where both users are members (for “shared group tabs” UI). */
export type SharedGroupTabListItem = {
  id: string;
  name: string;
  currency: string;
  createdAt: Date;
  memberUserIds: string[];
  /** Net for `forUserId` in this tab: positive = owed to them, negative = they owe. */
  balance: number;
};

/** Return type of getBalancesForTab. Use string | Date for JSON API responses. */
export type Balance = {
  /** Tab participant id (member or placeholder). */
  participantId: string;
  /** Linked user id when kind is member; null for placeholders. */
  userId: string | null;
  kind: string;
  displayName: string;
  amount: number;
  user: {
    id: string;
    email: string;
    name: string | null;
    username?: string | null;
  };
};

/** Return type of getWithMembers. Use string | Date for JSON API responses. */
export type TabWithMembers = {
  id: string;
  name: string;
  currency: string;
  createdAt: Date;
  /** Null or absent unless an owner archived the tab. */
  archivedAt?: Date | null;
  isDirect?: boolean;
  members: Array<{
    userId: string;
    role: string;
    user: { id: string; email: string; name: string | null; username?: string | null };
  }>;
  participants: Array<{
    id: string;
    kind: string;
    userId: string | null;
    displayName: string;
    user: { id: string; email: string; name: string | null; username?: string | null } | null;
  }>;
};

/** Return type of getPeopleForUserTabs. */
export type TabPeople = {
  id: string;
  name: string;
  currency: string;
  isDirect: boolean;
  archivedAt: Date | null;
  people: Array<{
    participantId: string;
    /** Null for placeholders. */
    userId: string | null;
    name: string;
    username: string | null;
  }>;
};

async function getBalancesForTab(tabId: string): Promise<Balance[]> {
  await ensureMemberParticipantsForTab(tabId);
  await backfillLedgerParticipantIdsForTab(tabId);

  const participants = await db
    .select({
      id: tabParticipantTable.id,
      kind: tabParticipantTable.kind,
      userId: tabParticipantTable.userId,
      displayName: tabParticipantTable.displayName,
    })
    .from(tabParticipantTable)
    .where(
      and(
        eq(tabParticipantTable.tabId, tabId),
        isNull(tabParticipantTable.mergedIntoParticipantId),
      ),
    );

  const balances: Record<string, number> = {};
  for (const p of participants) {
    balances[p.id] = 0;
  }

  const expenses = await db
    .select({
      paidById: expenseTable.paidById,
      paidByParticipantId: expenseTable.paidByParticipantId,
      amount: expenseTable.amount,
    })
    .from(expenseTable)
    .where(and(eq(expenseTable.tabId, tabId), isNull(expenseTable.deletedAt)));

  for (const exp of expenses) {
    let payerPid = exp.paidByParticipantId;
    if (!payerPid && exp.paidById) {
      payerPid = await getParticipantIdForTabUser(tabId, exp.paidById);
    }
    if (payerPid) {
      balances[payerPid] = (balances[payerPid] ?? 0) + Number(exp.amount);
    }
  }

  const splits = await db
    .select({
      participantId: expenseSplit.participantId,
      userId: expenseSplit.userId,
      amount: expenseSplit.amount,
    })
    .from(expenseSplit)
    .innerJoin(expenseTable, eq(expenseSplit.expenseId, expenseTable.id))
    .where(
      and(eq(expenseTable.tabId, tabId), isNull(expenseTable.deletedAt)),
    );

  for (const s of splits) {
    let pid = s.participantId;
    if (!pid && s.userId) {
      pid = await getParticipantIdForTabUser(tabId, s.userId);
    }
    if (pid) {
      balances[pid] = (balances[pid] ?? 0) - Number(s.amount);
    }
  }

  const settlements = await db
    .select()
    .from(settlementTable)
    .where(eq(settlementTable.tabId, tabId));

  for (const set of settlements) {
    const amount = Number(set.amount);
    let fromPid = set.fromParticipantId;
    let toPid = set.toParticipantId;
    if (!fromPid && set.fromUserId) {
      fromPid = await getParticipantIdForTabUser(tabId, set.fromUserId);
    }
    if (!toPid && set.toUserId) {
      toPid = await getParticipantIdForTabUser(tabId, set.toUserId);
    }
    if (fromPid) balances[fromPid] = (balances[fromPid] ?? 0) + amount;
    if (toPid) balances[toPid] = (balances[toPid] ?? 0) - amount;
  }

  const participantById = Object.fromEntries(participants.map((p) => [p.id, p]));
  const userIdsNeeding = [
    ...new Set(
      participants.map((p) => p.userId).filter((u): u is string => u != null),
    ),
  ];
  const users =
    userIdsNeeding.length > 0
      ? await db.select().from(user).where(inArray(user.id, userIdsNeeding))
      : [];
  const userMap = Object.fromEntries(users.map((u) => [u.id, u]));

  return Object.entries(balances)
    .filter(([, amount]) => Math.abs(amount) > 0.001)
    .map(([participantId, amount]) => {
      const meta = participantById[participantId];
      const uid = meta?.userId ?? null;
      const u = uid ? userMap[uid] : undefined;
      return {
        participantId,
        userId: uid,
        kind: meta?.kind ?? "member",
        displayName: meta?.displayName ?? "",
        amount,
        user: u
          ? {
              id: u.id,
              email: u.email,
              name: u.name,
              username: u.username,
            }
          : {
              id: participantId,
              email: "",
              name: meta?.displayName ?? null,
              username: null,
            },
      };
    });
}

/** Expense and settlement rows in the change log: grows with every change to a balance. */
async function countEntryChanges(client: DbClient, tabId: string): Promise<number> {
  const [row] = await client
    .select({ count: sql<number>`count(*)::int` })
    .from(changeLog)
    .where(
      and(
        eq(changeLog.tabId, tabId),
        inArray(changeLog.entityType, ["expense", "settlement"]),
      ),
    );
  return row?.count ?? 0;
}

export const tab = {
  getBalancesForTab,

  getTabsForUser: async (
    userId: string,
    options?: {
      includeDirect?: boolean;
      includeBalance?: boolean;
      /** Needs includeBalance. */
      includeDebts?: boolean;
      includeMemberIds?: boolean;
      includeLastExpenseDate?: boolean;
      includeExpenseCount?: boolean;
    },
  ): Promise<TabWithBalance[]> => {
    const includeDirect = options?.includeDirect ?? false;
    const includeBalance = options?.includeBalance ?? false;
    const includeMemberIds = options?.includeMemberIds ?? false;
    const includeLastExpenseDate = options?.includeLastExpenseDate ?? false;
    const includeExpenseCount = options?.includeExpenseCount ?? false;

    if (includeDirect) {
      const rows = await db
        .select({
          id: tabTable.id,
          name: tabTable.name,
          currency: tabTable.currency,
          createdAt: tabTable.createdAt,
          archivedAt: tabTable.archivedAt,
        })
        .from(tabTable)
        .innerJoin(tabMember, eq(tabTable.id, tabMember.tabId))
        .where(eq(tabMember.userId, userId))
        .orderBy(desc(tabTable.createdAt));
      return Promise.all(
        rows.map(async (r) => {
          const result: TabWithBalance = { ...r };
          if (includeBalance) {
            const balances = await getBalancesForTab(r.id);
            const myBalance = balances.find((b) => b.userId === userId);
            result.balance = myBalance ? myBalance.amount : 0;
            result.isSettled = isFullySettled(balances);
            if (options?.includeDebts) {
              result.debts = debtsForUser(balances, userId, r.currency);
            }
          }
          if (includeMemberIds) {
            const members = await db
              .select({ userId: tabMember.userId })
              .from(tabMember)
              .where(eq(tabMember.tabId, r.id));
            result.memberUserIds = members.map((m) => m.userId);
          }
          if (includeLastExpenseDate) {
            const [latestExp] = await db
              .select({ createdAt: expenseTable.createdAt })
              .from(expenseTable)
              .where(
                and(eq(expenseTable.tabId, r.id), isNull(expenseTable.deletedAt)),
              )
              .orderBy(desc(expenseTable.createdAt))
              .limit(1);
            const [latestSet] = await db
              .select({ createdAt: settlementTable.createdAt })
              .from(settlementTable)
              .where(eq(settlementTable.tabId, r.id))
              .orderBy(desc(settlementTable.createdAt))
              .limit(1);
            const expTime = latestExp?.createdAt
              ? new Date(latestExp.createdAt).getTime()
              : 0;
            const setTime = latestSet?.createdAt
              ? new Date(latestSet.createdAt).getTime()
              : 0;
            result.lastExpenseDate =
              expTime || setTime
                ? new Date(Math.max(expTime, setTime))
                : null;
          }
          if (includeExpenseCount) {
            const [countRow] = await db
              .select({ count: sql<number>`count(*)::int` })
              .from(expenseTable)
              .where(
                and(eq(expenseTable.tabId, r.id), isNull(expenseTable.deletedAt)),
              );
            result.expenseCount = countRow?.count ?? 0;
          }
          return result;
        }),
      );
    }

    const isDirectFalse = sql`${tabTable.isDirect} = false`;
    const rows = await db
      .select({
        id: tabTable.id,
        name: tabTable.name,
        currency: tabTable.currency,
        createdAt: tabTable.createdAt,
        archivedAt: tabTable.archivedAt,
      })
      .from(tabTable)
      .innerJoin(tabMember, eq(tabTable.id, tabMember.tabId))
      .where(and(eq(tabMember.userId, userId), isDirectFalse))
      .orderBy(desc(tabTable.createdAt));

    return Promise.all(
      rows.map(async (r) => {
        const result: TabWithBalance = { ...r };
        if (includeBalance) {
          const balances = await getBalancesForTab(r.id);
          const myBalance = balances.find((b) => b.userId === userId);
          result.balance = myBalance ? myBalance.amount : 0;
          result.isSettled = isFullySettled(balances);
          if (options?.includeDebts) {
            result.debts = debtsForUser(balances, userId, r.currency);
          }
        }
        if (includeMemberIds) {
          const members = await db
            .select({ userId: tabMember.userId })
            .from(tabMember)
            .where(eq(tabMember.tabId, r.id));
          result.memberUserIds = members.map((m) => m.userId);
        }
        if (includeLastExpenseDate) {
          const [latestExp] = await db
            .select({ createdAt: expenseTable.createdAt })
            .from(expenseTable)
            .where(
              and(eq(expenseTable.tabId, r.id), isNull(expenseTable.deletedAt)),
            )
            .orderBy(desc(expenseTable.createdAt))
            .limit(1);
          const [latestSet] = await db
            .select({ createdAt: settlementTable.createdAt })
            .from(settlementTable)
            .where(eq(settlementTable.tabId, r.id))
            .orderBy(desc(settlementTable.createdAt))
            .limit(1);
          const expTime = latestExp?.createdAt
            ? new Date(latestExp.createdAt).getTime()
            : 0;
          const setTime = latestSet?.createdAt
            ? new Date(latestSet.createdAt).getTime()
            : 0;
          result.lastExpenseDate =
            expTime || setTime ? new Date(Math.max(expTime, setTime)) : null;
        }
        if (includeExpenseCount) {
          const [countRow] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(expenseTable)
            .where(
              and(eq(expenseTable.tabId, r.id), isNull(expenseTable.deletedAt)),
            );
          result.expenseCount = countRow?.count ?? 0;
        }
        return result;
      }),
    );
  },

  getDirectTabsForUser: async (userId: string): Promise<FriendTab[]> => {
    const isDirectTrue = sql`${tabTable.isDirect} = true`;
    const directTabs = await db
      .select({
        id: tabTable.id,
        currency: tabTable.currency,
        createdAt: tabTable.createdAt,
      })
      .from(tabTable)
      .innerJoin(tabMember, eq(tabTable.id, tabMember.tabId))
      .where(and(isDirectTrue, eq(tabMember.userId, userId)))
      .orderBy(desc(tabTable.createdAt));

    if (directTabs.length === 0) return [];

    const tabIds = directTabs.map((t) => t.id);

    // Batch all simple queries across all tabs at once
    const [allMembers, expenseCounts, latestExpenses, latestSettlements] =
      await Promise.all([
        db
          .select({
            tabId: tabMember.tabId,
            userId: tabMember.userId,
            email: user.email,
            name: user.name,
            username: user.username,
          })
          .from(tabMember)
          .innerJoin(user, eq(tabMember.userId, user.id))
          .where(inArray(tabMember.tabId, tabIds)),

        db
          .select({
            tabId: expenseTable.tabId,
            count: sql<number>`count(*)::int`,
          })
          .from(expenseTable)
          .where(
            and(inArray(expenseTable.tabId, tabIds), isNull(expenseTable.deletedAt)),
          )
          .groupBy(expenseTable.tabId),

        db
          .select({
            tabId: expenseTable.tabId,
            createdAt: sql<Date>`max(${expenseTable.createdAt})`,
          })
          .from(expenseTable)
          .where(
            and(inArray(expenseTable.tabId, tabIds), isNull(expenseTable.deletedAt)),
          )
          .groupBy(expenseTable.tabId),

        db
          .select({
            tabId: settlementTable.tabId,
            createdAt: sql<Date>`max(${settlementTable.createdAt})`,
          })
          .from(settlementTable)
          .where(inArray(settlementTable.tabId, tabIds))
          .groupBy(settlementTable.tabId),
      ]);

    const membersByTab = new Map<string, typeof allMembers>();
    for (const m of allMembers) {
      const list = membersByTab.get(m.tabId) ?? [];
      list.push(m);
      membersByTab.set(m.tabId, list);
    }
    const countByTab = new Map(expenseCounts.map((r) => [r.tabId, r.count]));
    const latestExpByTab = new Map(latestExpenses.map((r) => [r.tabId, r.createdAt]));
    const latestSetByTab = new Map(latestSettlements.map((r) => [r.tabId, r.createdAt]));

    // Parallelize balance computation (each call is independent)
    const balancesByTab = new Map(
      await Promise.all(
        tabIds.map(async (id) => [id, await getBalancesForTab(id)] as const),
      ),
    );

    const result: FriendTab[] = [];
    for (const t of directTabs) {
      const members = membersByTab.get(t.id) ?? [];
      const other = members.find((m) => m.userId !== userId);
      if (other) {
        const balances = balancesByTab.get(t.id) ?? [];
        const myBalance = balances.find((b) => b.userId === userId);
        const expTime = latestExpByTab.get(t.id)
          ? new Date(latestExpByTab.get(t.id)!).getTime()
          : 0;
        const setTime = latestSetByTab.get(t.id)
          ? new Date(latestSetByTab.get(t.id)!).getTime()
          : 0;
        const lastExpenseDate =
          expTime || setTime ? new Date(Math.max(expTime, setTime)) : null;
        result.push({
          id: t.id,
          currency: t.currency,
          createdAt: t.createdAt,
          balance: myBalance ? myBalance.amount : 0,
          expenseCount: countByTab.get(t.id) ?? 0,
          lastExpenseDate,
          friend: {
            id: other.userId,
            email: other.email,
            name: other.name,
            username: other.username,
          },
        });
      }
    }

    return result;
  },

  /**
   * Every tab the user is in with its people (placeholders included), most
   * recently used first. Three queries however many tabs there are.
   */
  getPeopleForUserTabs: async (userId: string, limit = 100): Promise<TabPeople[]> => {
    const tabs = await db
      .select({
        id: tabTable.id,
        name: tabTable.name,
        currency: tabTable.currency,
        isDirect: tabTable.isDirect,
        archivedAt: tabTable.archivedAt,
      })
      .from(tabTable)
      .innerJoin(tabMember, eq(tabTable.id, tabMember.tabId))
      .where(eq(tabMember.userId, userId))
      .orderBy(
        desc(
          sql`coalesce((select max(${expenseTable.createdAt}) from ${expenseTable} where ${expenseTable.tabId} = ${tabTable.id}), ${tabTable.createdAt})`,
        ),
      )
      .limit(limit);
    if (tabs.length === 0) return [];
    const tabIds = tabs.map((t) => t.id);

    // Members from before participants existed get their row on first use.
    const missing = await db
      .selectDistinct({ tabId: tabMember.tabId })
      .from(tabMember)
      .leftJoin(
        tabParticipantTable,
        and(
          eq(tabParticipantTable.tabId, tabMember.tabId),
          eq(tabParticipantTable.userId, tabMember.userId),
        ),
      )
      .where(and(inArray(tabMember.tabId, tabIds), isNull(tabParticipantTable.id)));
    for (const m of missing) await ensureMemberParticipantsForTab(m.tabId);

    const people = await db
      .select({
        tabId: tabParticipantTable.tabId,
        participantId: tabParticipantTable.id,
        userId: tabParticipantTable.userId,
        displayName: tabParticipantTable.displayName,
        name: user.name,
        username: user.username,
      })
      .from(tabParticipantTable)
      .leftJoin(user, eq(tabParticipantTable.userId, user.id))
      .where(
        and(
          inArray(tabParticipantTable.tabId, tabIds),
          isNull(tabParticipantTable.mergedIntoParticipantId),
        ),
      )
      .orderBy(tabParticipantTable.createdAt);

    return tabs.map((t) => ({
      ...t,
      people: people
        .filter((p) => p.tabId === t.id)
        .map((p) => ({
          participantId: p.participantId,
          userId: p.userId,
          name: p.name?.trim() || p.username || p.displayName,
          username: p.username,
        })),
    }));
  },

  getWithMembers: async (tabId: string) => {
    const [t] = await db
      .select()
      .from(tabTable)
      .where(eq(tabTable.id, tabId))
      .limit(1);

    if (!t) return null;

    const members = await db
      .select({
        userId: tabMember.userId,
        role: tabMember.role,
        email: user.email,
        name: user.name,
        username: user.username,
      })
      .from(tabMember)
      .innerJoin(user, eq(tabMember.userId, user.id))
      .where(eq(tabMember.tabId, tabId));

    await ensureMemberParticipantsForTab(tabId);
    await backfillLedgerParticipantIdsForTab(tabId);

    const participantRows = await listActiveParticipantsForTab(tabId);
    const participantUserIds = [
      ...new Set(
        participantRows.map((p) => p.userId).filter((u): u is string => u != null),
      ),
    ];
    const pUsers =
      participantUserIds.length > 0
        ? await db.select().from(user).where(inArray(user.id, participantUserIds))
        : [];
    const pUserMap = Object.fromEntries(pUsers.map((u) => [u.id, u]));

    return {
      ...t,
      members: members.map((m) => ({
        userId: m.userId,
        role: m.role,
        user: { id: m.userId, email: m.email, name: m.name, username: m.username },
      })),
      participants: participantRows.map((p) => {
        const u = p.userId ? pUserMap[p.userId] : undefined;
        return {
          id: p.id,
          kind: p.kind,
          userId: p.userId,
          displayName: p.displayName,
          user: u
            ? {
                id: u.id,
                email: u.email,
                name: u.name,
                username: u.username,
              }
            : null,
        };
      }),
    };
  },

  create: async (
    name: string,
    userId: string,
    currency: string = "USD",
  ): Promise<string> => {
    const [inserted] = await db
      .insert(tabTable)
      .values({ name, currency })
      .returning({ id: tabTable.id });
    const id = inserted!.id;
    await db.insert(tabMember).values({
      tabId: id,
      userId,
      role: "owner",
    });
    await ensureMemberParticipantsForTab(id);
    return id;
  },

  update: async (
    tabId: string,
    updates: { name?: string; currency?: string },
  ): Promise<void> => {
    const set: Record<string, unknown> = {};
    if (updates.name !== undefined) set.name = updates.name;
    if (updates.currency !== undefined) set.currency = updates.currency;
    if (Object.keys(set).length === 0) return;
    await changeTransaction(async (tx) => {
      const [before] = await tx
        .select({ currency: tabTable.currency })
        .from(tabTable)
        .where(eq(tabTable.id, tabId))
        .limit(1);
      await tx.update(tabTable).set(set).where(eq(tabTable.id, tabId));
      // A rename changes no amount, so only a currency change enters the feed.
      if (before && updates.currency !== undefined && updates.currency !== before.currency) {
        await recordChanges(tx, [
          { tabId, entityType: "tab", entityId: tabId, op: "upsert" },
        ]);
      }
    });
  },

  /**
   * Archives a tab for everyone in it, if every balance is zero. `changed`: an
   * expense or payment came in while checking, so the caller should try again.
   */
  archive: async (tabId: string): Promise<"archived" | "unsettled" | "changed"> => {
    const before = await countEntryChanges(db, tabId);
    if (!isFullySettled(await getBalancesForTab(tabId))) return "unsettled";
    return changeTransaction(async (tx) => {
      // Waits for entries being saved: they hold the row through a foreign key.
      await tx.select({ id: tabTable.id }).from(tabTable).where(eq(tabTable.id, tabId)).for("update");
      if ((await countEntryChanges(tx, tabId)) !== before) return "changed";
      const updated = await tx
        .update(tabTable)
        .set({ archivedAt: new Date() })
        .where(and(eq(tabTable.id, tabId), isNull(tabTable.archivedAt)))
        .returning({ id: tabTable.id });
      if (updated.length > 0) {
        await recordChanges(tx, [{ tabId, entityType: "tab", entityId: tabId, op: "upsert" }]);
      }
      return "archived";
    });
  },

  unarchive: async (tabId: string): Promise<void> => {
    await changeTransaction(async (tx) => {
      const updated = await tx
        .update(tabTable)
        .set({ archivedAt: null })
        .where(and(eq(tabTable.id, tabId), isNotNull(tabTable.archivedAt)))
        .returning({ id: tabTable.id });
      if (updated.length > 0) {
        await recordChanges(tx, [{ tabId, entityType: "tab", entityId: tabId, op: "upsert" }]);
      }
    });
  },

  /**
   * Deletes a tab. Its `change_log` rows go with it (cascade), so each
   * member gets a `tab_tombstone` first and their next `get_changes` reports
   * the tab as deleted. (No product feature calls this yet.)
   */
  delete: async (tabId: string): Promise<void> => {
    await db.transaction(async (tx) => {
      const members = await tx
        .select({ userId: tabMember.userId })
        .from(tabMember)
        .where(eq(tabMember.tabId, tabId));
      if (members.length > 0) {
        await tx
          .insert(tabTombstone)
          .values(members.map((m) => ({ tabId, userId: m.userId })))
          .onConflictDoNothing();
      }
      await tx.delete(tabTable).where(eq(tabTable.id, tabId));
    });
    await announceTabChanged(tabId);
  },

  addMember: async (
    tabId: string,
    targetUserId: string,
    role: string,
  ): Promise<void> => {
    // Invite links are reusable, so the same person can join twice at once.
    await db
      .insert(tabMember)
      .values({ tabId, userId: targetUserId, role })
      .onConflictDoNothing();
    await ensureMemberParticipantsForTab(tabId);
    await announceTabChanged(tabId);
  },

  removeMember: async (tabId: string, targetUserId: string): Promise<void> => {
    // change-log: the tab_member delete trigger records the membership change. Dropping
    // the leaver's participant only happens when no row references it, so no entity changes.
    // change-log: exempt
    await db
      .delete(tabMember)
      .where(
        and(eq(tabMember.tabId, tabId), eq(tabMember.userId, targetUserId)),
      );

    await db
      .delete(tabParticipantTable)
      .where(
        and(
          eq(tabParticipantTable.tabId, tabId),
          eq(tabParticipantTable.userId, targetUserId),
          eq(tabParticipantTable.kind, "member"),
          isNull(tabParticipantTable.mergedIntoParticipantId),
          notExists(
            db
              .select({ one: sql`1` })
              .from(expenseTable)
              .where(
                and(
                  eq(expenseTable.paidByParticipantId, tabParticipantTable.id),
                  isNull(expenseTable.deletedAt),
                ),
              ),
          ),
          notExists(
            db
              .select({ one: sql`1` })
              .from(expenseSplit)
              .where(eq(expenseSplit.participantId, tabParticipantTable.id)),
          ),
          notExists(
            db
              .select({ one: sql`1` })
              .from(settlementTable)
              .where(
                or(
                  eq(settlementTable.fromParticipantId, tabParticipantTable.id),
                  eq(settlementTable.toParticipantId, tabParticipantTable.id),
                ),
              ),
          ),
        ),
      );
    await announceTabChanged(tabId);
  },

  isMember: async (tabId: string, userId: string): Promise<boolean> => {
    const [member] = await db
      .select({ userId: tabMember.userId })
      .from(tabMember)
      .where(and(eq(tabMember.tabId, tabId), eq(tabMember.userId, userId)))
      .limit(1);
    return !!member;
  },

  getMembers: async (
    tabId: string,
  ): Promise<Array<{ userId: string; role: string }>> => {
    const rows = await db
      .select({ userId: tabMember.userId, role: tabMember.role })
      .from(tabMember)
      .where(eq(tabMember.tabId, tabId));
    return rows;
  },

  getCurrency: async (tabId: string): Promise<string | null> => {
    const [row] = await db
      .select({ currency: tabTable.currency })
      .from(tabTable)
      .where(eq(tabTable.id, tabId))
      .limit(1);
    return row?.currency ?? null;
  },

  getTabInfoForNotifications: async (
    tabId: string,
    forUserId: string,
  ): Promise<{
    name: string;
    isDirect: boolean;
    currency: string;
    displayName: string;
  } | null> => {
    const [tabRow] = await db
      .select({
        name: tabTable.name,
        isDirect: tabTable.isDirect,
        currency: tabTable.currency,
      })
      .from(tabTable)
      .where(eq(tabTable.id, tabId))
      .limit(1);
    if (!tabRow) return null;
    let displayName = tabRow.name ?? "Tab";
    if (tabRow.isDirect) {
      const [otherUser] = await db
        .select({ name: user.name, username: user.username })
        .from(tabMember)
        .innerJoin(user, eq(tabMember.userId, user.id))
        .where(
          and(
            eq(tabMember.tabId, tabId),
            ne(tabMember.userId, forUserId),
          ),
        )
        .limit(1);
      if (otherUser) {
        displayName =
          otherUser.name ??
          (otherUser.username ? `@${otherUser.username}` : null) ??
          displayName;
      }
    }
    return {
      name: tabRow.name ?? "Tab",
      isDirect: tabRow.isDirect ?? false,
      currency: tabRow.currency ?? "USD",
      displayName,
    };
  },

  listGroupTabsSharedBetweenUsers: async (
    userId1: string,
    userId2: string,
    options?: { forUserId?: string },
  ): Promise<SharedGroupTabListItem[]> => {
    const forUserId = options?.forUserId ?? userId1;
    const tabMemberB = alias(tabMember, "tab_member_b");
    const rows = await db
      .select({
        id: tabTable.id,
        name: tabTable.name,
        currency: tabTable.currency,
        createdAt: tabTable.createdAt,
      })
      .from(tabTable)
      .innerJoin(
        tabMember,
        and(eq(tabTable.id, tabMember.tabId), eq(tabMember.userId, userId1)),
      )
      .innerJoin(
        tabMemberB,
        and(eq(tabTable.id, tabMemberB.tabId), eq(tabMemberB.userId, userId2)),
      )
      .where(eq(tabTable.isDirect, false))
      .orderBy(desc(tabTable.createdAt));

    if (rows.length === 0) return [];

    const tabIds = rows.map((r) => r.id);
    const memberRows = await db
      .select({ tabId: tabMember.tabId, userId: tabMember.userId })
      .from(tabMember)
      .where(inArray(tabMember.tabId, tabIds));

    const byTab = new Map<string, string[]>();
    for (const m of memberRows) {
      const list = byTab.get(m.tabId) ?? [];
      list.push(m.userId);
      byTab.set(m.tabId, list);
    }

    const base = rows.map((r) => ({
      ...r,
      memberUserIds: byTab.get(r.id) ?? [],
    }));

    return Promise.all(
      base.map(async (r) => {
        const balances = await getBalancesForTab(r.id);
        const mine = balances.find((b) => b.userId === forUserId);
        return { ...r, balance: mine?.amount ?? 0 };
      }),
    );
  },

  createDirect: async (
    userId1: string,
    userId2: string,
    currency: string = "USD",
  ): Promise<string> => {
    const user1DirectTabs = await db
      .select({ tabId: tabMember.tabId })
      .from(tabTable)
      .innerJoin(tabMember, eq(tabTable.id, tabMember.tabId))
      .where(
        and(eq(tabTable.isDirect, true), eq(tabMember.userId, userId1)),
      );
    const tabIds = user1DirectTabs.map((d) => d.tabId);
    if (tabIds.length > 0) {
      const [existing] = await db
        .select({ tabId: tabMember.tabId })
        .from(tabMember)
        .where(
          and(
            inArray(tabMember.tabId, tabIds),
            eq(tabMember.userId, userId2),
          ),
        )
        .limit(1);
      if (existing) return existing.tabId;
    }
    const [inserted] = await db
      .insert(tabTable)
      .values({ name: "Direct", isDirect: true, currency })
      .returning({ id: tabTable.id });
    const id = inserted!.id;
    await db.insert(tabMember).values([
      { tabId: id, userId: userId1, role: "member" },
      { tabId: id, userId: userId2, role: "member" },
    ]);
    await ensureMemberParticipantsForTab(id);
    return id;
  },
};
