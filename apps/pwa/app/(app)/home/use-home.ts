import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import {
  collectDebts,
  homeTotals,
  totalsCurrency,
  type HomeItem,
} from "@/lib/home-balances";
import { fxRatesQuery, friendsQuery, tabsQuery } from "@/lib/queries";
import { useDefaultCurrency } from "@/lib/use-default-currency";

/** Everything the Tabs page shows: totals per person, and one list of tabs and friends. */
export function useHome() {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id ?? "";
  const defaultCurrency = useDefaultCurrency();
  const tabsResult = useQuery(tabsQuery());
  const friendsResult = useQuery(friendsQuery());
  const tabs = tabsResult.data;
  const friends = friendsResult.data;

  const debts = useMemo(
    () => collectDebts(tabs ?? [], friends ?? []),
    [tabs, friends],
  );
  const { currency, needRates } = useMemo(
    () => totalsCurrency(debts, defaultCurrency),
    [debts, defaultCurrency],
  );
  const rates = useQuery(fxRatesQuery(currency, needRates));
  const totals = useMemo(
    () => homeTotals(debts, currency, rates.data ?? {}),
    [debts, currency, rates.data],
  );

  const items = useMemo(
    (): HomeItem[] => [
      ...(friends ?? []).map((f) => ({
        id: f.id,
        name: f.friend.name || f.friend.username || "Someone",
        username: f.friend.username ?? null,
        people: [{ id: f.friend.id }],
        balance: f.balance,
        currency: f.currency,
        expenseCount: f.expenseCount ?? 0,
        lastExpenseDate: f.lastExpenseDate ? String(f.lastExpenseDate) : null,
        isSettled: Math.abs(f.balance) < 0.005,
        archived: false,
      })),
      ...(tabs ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        people: [
          ...(t.memberUserIds ?? []).filter((id) => id !== userId).map((id) => ({ id })),
          // People without an account are only known from what they owe.
          ...(t.debts ?? [])
            .filter((d) => d.userId === null)
            .map((d) => ({ id: d.participantId, name: d.name, placeholder: true })),
        ],
        balance: t.balance ?? 0,
        currency: t.currency,
        expenseCount: t.expenseCount ?? 0,
        lastExpenseDate: t.lastExpenseDate ? String(t.lastExpenseDate) : null,
        isSettled: t.isSettled ?? false,
        archived: !!t.archivedAt,
      })),
    ],
    [friends, tabs, userId],
  );

  return {
    userId,
    firstName: session?.user?.name?.trim().split(/\s+/)[0] ?? "",
    totals,
    items,
    loading: !tabs || !friends,
    /** The totals would be wrong until the rates are in. */
    ratesPending: needRates.length > 0 && rates.isPending && rates.fetchStatus !== "paused",
    failed: (tabsResult.isError && !tabs) || (friendsResult.isError && !friends),
    retry: () => {
      void tabsResult.refetch();
      void friendsResult.refetch();
    },
  };
}
