import { useMemo } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { dayLabel } from "@/lib/activity-days";
import { getDisplayName } from "@/lib/display-name";
import type { ExpenseListItem, Settlement } from "@/lib/domain-types";
import { toEntryDate } from "@/lib/format-date";
import {
  expenseListQuery,
  settlementsQuery,
  type ExpenseListFilter,
} from "@/lib/queries";

export type FeedFilter = ExpenseListFilter | "settlements";

export type FeedEntry =
  | { type: "expense"; id: string; date: Date; expense: ExpenseListItem }
  | { type: "settlement"; id: string; date: Date; settlement: Settlement };

export type FeedDay = { label: string; entries: FeedEntry[] };

/**
 * Expenses and payments as one list, newest first. Payments older than the
 * oldest loaded expense wait until the expenses around them are loaded, so
 * nothing gets inserted between lines that are already on screen.
 */
export function mergeFeed(
  expenses: readonly ExpenseListItem[],
  settlements: readonly Settlement[],
  hasMore: boolean,
): FeedEntry[] {
  const seen = new Set<string>();
  const entries: FeedEntry[] = [];
  for (const expense of expenses) {
    if (seen.has(expense.id)) continue;
    seen.add(expense.id);
    entries.push({
      type: "expense",
      id: expense.id,
      date: toEntryDate(expense.expenseDate),
      expense,
    });
  }
  const oldest = hasMore
    ? Math.min(...entries.map((e) => e.date.getTime()))
    : -Infinity;
  for (const settlement of settlements) {
    const date = toEntryDate(settlement.settlementDate);
    if (date.getTime() < oldest) continue;
    entries.push({ type: "settlement", id: settlement.id, date, settlement });
  }
  const created = (e: FeedEntry) =>
    new Date(e.type === "expense" ? e.expense.createdAt : e.settlement.createdAt).getTime();
  return entries.sort(
    (a, b) => b.date.getTime() - a.date.getTime() || created(b) - created(a),
  );
}

export function feedDays(entries: readonly FeedEntry[], now = new Date()): FeedDay[] {
  const days: FeedDay[] = [];
  for (const entry of entries) {
    const label = dayLabel(entry.date, now);
    const last = days.at(-1);
    if (last?.label === label) last.entries.push(entry);
    else days.push({ label, entries: [entry] });
  }
  return days;
}

export function useTabFeed(
  tabId: string,
  userId: string,
  { filter = "all", search = "" }: { filter?: FeedFilter; search?: string } = {},
) {
  const wantsExpenses = filter !== "settlements";
  const wantsSettlements = filter !== "owed" && filter !== "owe";

  const expensesQuery = useInfiniteQuery({
    ...expenseListQuery(tabId, wantsExpenses ? filter : "all", wantsExpenses ? search : ""),
    // Keep the previous results on screen while the next ones load, but never
    // another tab's.
    placeholderData: (prev, prevQuery) =>
      prevQuery?.queryKey[1] === tabId ? prev : undefined,
    enabled: !!tabId && !!userId && wantsExpenses,
  });
  const payments = useQuery(settlementsQuery(tabId));
  const hasMore = wantsExpenses && !!expensesQuery.hasNextPage;

  const settlements = useMemo(() => {
    if (!wantsSettlements) return [];
    const words = search.toLowerCase();
    return (payments.data ?? []).filter((s) => {
      if (filter === "involved" && s.fromUserId !== userId && s.toUserId !== userId) {
        return false;
      }
      return (
        !words ||
        [s.fromUser, s.toUser].some((u) =>
          `${u.name ?? ""} ${u.username ?? ""} ${getDisplayName(u, userId)}`
            .toLowerCase()
            .includes(words),
        )
      );
    });
  }, [payments.data, wantsSettlements, filter, search, userId]);

  const entries = useMemo(
    () =>
      mergeFeed(
        wantsExpenses ? (expensesQuery.data?.pages.flatMap((p) => p.expenses) ?? []) : [],
        settlements,
        hasMore,
      ),
    [wantsExpenses, expensesQuery.data, settlements, hasMore],
  );

  const missing =
    (wantsExpenses && expensesQuery.isError && !expensesQuery.data) ||
    (!wantsExpenses && payments.isError && !payments.data);

  return {
    entries,
    /** Nothing to show yet. */
    loading:
      !missing &&
      ((wantsExpenses && !expensesQuery.data) || (!wantsExpenses && !payments.data)),
    /** Showing the previous filter or search while the new one loads. */
    updating: wantsExpenses && expensesQuery.isPlaceholderData,
    /** Failed, with nothing cached to show. */
    missing,
    /** What's on screen may be old or incomplete. */
    stale:
      !missing &&
      ((wantsExpenses && expensesQuery.isError && !expensesQuery.isFetchNextPageError) ||
        (wantsSettlements && payments.isError)),
    retry: () => {
      if (expensesQuery.isError) void expensesQuery.refetch();
      if (payments.isError) void payments.refetch();
    },
    retrying: expensesQuery.isFetching || payments.isFetching,
    hasMore,
    loadMore: () => void expensesQuery.fetchNextPage(),
    loadingMore: expensesQuery.isFetchingNextPage,
    loadMoreFailed: expensesQuery.isFetchNextPageError,
    fetching: expensesQuery.isFetching,
  };
}
