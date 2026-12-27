import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useHome } from "@/app/(app)/home/use-home";
import { collectDebts, firstName, homeTotals, totalsCurrency } from "@/lib/home-balances";
import { ApiError, friendsQuery, fxRatesQuery, personQuery, tabsQuery } from "@/lib/queries";
import { useDefaultCurrency } from "@/lib/use-default-currency";

/** One person, and what's owed between you two in every tab you share. */
export function useFriend(friendId: string) {
  const home = useHome();
  const defaultCurrency = useDefaultCurrency();
  const personResult = useQuery(personQuery(friendId));
  const { data: tabs } = useQuery(tabsQuery());
  const { data: friends } = useQuery(friendsQuery());

  const debts = useMemo(
    () => collectDebts(tabs ?? [], friends ?? []).filter((d) => d.personId === friendId),
    [tabs, friends, friendId],
  );
  const { currency, needRates } = totalsCurrency(debts, defaultCurrency);
  const rates = useQuery(fxRatesQuery(currency, needRates));
  const totals = homeTotals(debts, currency, rates.data ?? {});

  const friendTab = friends?.find((f) => f.friend.id === friendId);
  const shared = home.items
    .filter(
      (i) =>
        i.id === friendTab?.id ||
        i.people.some((p) => p.id === friendId) ||
        // They left, but still owe or are owed.
        debts.some((d) => d.tabId === i.id),
    )
    .map((i) => ({
      ...i,
      direct: i.id === friendTab?.id,
      between: debts.find((d) => d.tabId === i.id)?.amount ?? 0,
    }))
    .sort(
      (a, b) =>
        Number(b.direct) - Number(a.direct) ||
        Number(a.archived) - Number(b.archived) ||
        Number(b.between !== 0) - Number(a.between !== 0),
    );

  // What's already on this device shows the name at once.
  const known = personResult.data ?? friendTab?.friend;
  const name = known ? firstName(known.name, known.username) : debts[0]?.name;

  const { error } = personResult;
  return {
    name,
    username: known?.username ?? null,
    canPoke: personResult.data?.canPoke ?? !!friendTab,
    shared,
    currency,
    approximate: totals.approximate,
    /** Undefined while loading, or when a currency has no exchange rate. */
    total:
      home.loading || totals.unconverted.length > 0
        ? undefined
        : (totals.owed[0]?.amount ?? 0) - (totals.owe[0]?.amount ?? 0),
    loading: home.loading || (!name && personResult.isPending),
    notFound: error instanceof ApiError && error.status === 404,
    failed: home.failed || (!name && personResult.isError),
    retry: () => {
      home.retry();
      void personResult.refetch();
    },
  };
}
