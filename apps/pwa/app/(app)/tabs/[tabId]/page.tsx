import { useCallback, useEffect, useMemo, useState } from "react";
import useInfiniteScroll from "react-infinite-scroll-hook";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  balancesQuery,
  expenseListQuery,
  settlementsQuery,
  sharedGroupTabsQuery,
  tabQuery,
} from "@/lib/queries";
import { authClient } from "@/lib/auth-client";
import { useParams, Link } from "@/lib/navigation";
import { useNavTitle } from "../../context/nav-title-context";
import { SettleUpForm } from "./settle-up-form";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getDisplayName } from "@/lib/display-name";
import { UserAvatar } from "@/components/user-avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronRight, Search, SortDesc, UserPlus, Wallet, X } from "lucide-react";
import {
  TabPageSkeleton,
  ExpenseListSkeleton,
  BalancesRowsSkeleton,
} from "@/components/page-skeletons";
import { TabExpensesChart } from "@/components/tab-expenses-chart";
import { AnimatedCard } from "@/components/motion/animated-card";
import { StaggerItem } from "@/components/motion/stagger-item";
import { StaggerList } from "@/components/motion/stagger-list";
import { QueryErrorCard, QueryErrorInline } from "@/components/query-error";
import { formatAmount } from "@/lib/format-amount";
import { toEntryDate } from "@/lib/format-date";
import { TabExpenseCard } from "@/components/tab-expense-card";
import type { Balance, Expense } from "@/lib/domain-types";
import { TabSettlementCard } from "@/components/tab-settlement-card";
import { PaymentReminderDialog } from "@/components/payment-reminder-dialog";
import { simplifyDebts } from "shared";
import { cn } from "@/lib/utils";
import { useAddedExpenseHighlight } from "./use-added-expense-highlight";

function balancePartyLabel(
  b: Balance,
  currentUserId: string,
): string {
  if (b.userId === currentUserId) return "You";
  return getDisplayName(
    {
      id: b.userId ?? b.participantId,
      name: b.user.name ?? b.displayName,
      username: b.user.username,
      email: b.user.email,
    },
    currentUserId,
  );
}

function balanceAvatarSeed(b: Balance): string {
  return b.userId ?? b.participantId;
}

const EMPTY_PARTICIPANTS: never[] = [];

export function TabPage() {
  const { tabId } = useParams<{ tabId: string }>();
  const tabIdOrEmpty = tabId ?? "";
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id ?? "";
  const setNavTitle = useNavTitle();

  const [expenseFilter, setExpenseFilter] = useState<
    "all" | "involved" | "owed" | "owe" | "settlements"
  >("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchInput("");
    setDebouncedSearch("");
  };

  const { data: tab, isPending: tabPending } = useQuery(
    tabQuery(tabIdOrEmpty),
  );

  const expenseListOptions = expenseListQuery(
    tabIdOrEmpty,
    expenseFilter === "settlements" ? "all" : expenseFilter,
    debouncedSearch,
  );
  const expensesEnabled =
    !!tabIdOrEmpty &&
    !!session?.user &&
    (expenseFilter !== "settlements" || !!debouncedSearch);
  const {
    data: expensesData,
    isPending: expensesPending,
    isPlaceholderData: expensesArePlaceholder,
    isFetching: expensesFetching,
    isError: expensesError,
    isFetchNextPageError: loadMoreExpensesError,
    refetch: refetchExpenses,
    fetchNextPage: fetchNextExpenses,
    hasNextPage: hasMoreExpenses,
    isFetchingNextPage: isLoadingMoreExpenses,
  } = useInfiniteQuery({
    ...expenseListOptions,
    // Keep the previous filter/search results on screen while the next one
    // loads — but never another tab's expenses.
    placeholderData: (prev, prevQuery) =>
      prevQuery?.queryKey[1] === tabIdOrEmpty ? prev : undefined,
    enabled: expensesEnabled,
  });
  const expensesLoading =
    expensesEnabled &&
    (expensesPending || (expensesArePlaceholder && expensesFetching));
  const rawExpenses = useMemo(() => {
    const flat = expensesData?.pages.flatMap((p) => p?.expenses ?? []) ?? [];
    const seen = new Set<string>();
    return flat.filter((e) => {
      if (seen.has(e.id)) return false;
      seen.add(e.id);
      return true;
    });
  }, [expensesData]);

  const expenses = useMemo(() => {
    if (expenseFilter === "settlements" && !debouncedSearch) return [];
    if (expenseFilter === "all" || expenseFilter === "settlements") {
      return rawExpenses;
    }
    return rawExpenses.filter((e) => {
      const isPayer = e.paidById === currentUserId;
      const isInSplits =
        e.splits?.some((s) => s.userId === currentUserId) ?? false;
      if (expenseFilter === "involved") return isPayer || isInSplits;
      if (expenseFilter === "owed") return isPayer;
      if (expenseFilter === "owe") return isInSplits && !isPayer;
      return true;
    });
  }, [rawExpenses, expenseFilter, currentUserId, debouncedSearch]);

  const {
    data: settlements,
    isLoading: settlementsLoading,
    isFetching: settlementsFetching,
    isError: settlementsError,
    refetch: refetchSettlements,
  } = useQuery(settlementsQuery(tabIdOrEmpty));

  const { data: balances, isPending: balancesPending } = useQuery(
    balancesQuery(tabIdOrEmpty),
  );

  const tabCurrency = tab?.currency ?? "USD";

  const groupDebtRows = useMemo(() => {
    if (!balances || balances.length === 0) return [];
    const byId = Object.fromEntries(
      balances.map((b) => [b.participantId, b]),
    );
    const myParticipantId = balances.find(
      (b) => b.userId === currentUserId,
    )?.participantId;
    const { transfers } = simplifyDebts(
      balances.map((b) => ({
        participantId: b.participantId,
        amount: b.amount,
      })),
      { currency: tabCurrency },
    );
    return transfers
      .map((t) => {
        const from = byId[t.fromParticipantId];
        const to = byId[t.toParticipantId];
        if (!from || !to) return null;
        return { ...t, from, to };
      })
      .filter(
        (
          row,
        ): row is {
          fromParticipantId: string;
          toParticipantId: string;
          amount: number;
          from: Balance;
          to: Balance;
        } => row != null,
      )
      .sort((a, b) => {
        const aInvolvesMe =
          a.from.participantId === myParticipantId ||
          a.to.participantId === myParticipantId;
        const bInvolvesMe =
          b.from.participantId === myParticipantId ||
          b.to.participantId === myParticipantId;
        if (aInvolvesMe !== bInvolvesMe) return aInvolvesMe ? -1 : 1;
        if (aInvolvesMe && bInvolvesMe) {
          const aOwesMe = a.to.participantId === myParticipantId;
          const bOwesMe = b.to.participantId === myParticipantId;
          if (aOwesMe !== bOwesMe) return aOwesMe ? -1 : 1;
        }
        return b.amount - a.amount;
      });
  }, [balances, currentUserId, tabCurrency]);

  const groupMyNet = useMemo(() => {
    if (!balances) return 0;
    return balances.find((b) => b.userId === currentUserId)?.amount ?? 0;
  }, [balances, currentUserId]);

  const groupMyDebtRows = useMemo(
    () =>
      groupDebtRows.filter(
        (row) =>
          row.from.userId === currentUserId || row.to.userId === currentUserId,
      ),
    [groupDebtRows, currentUserId],
  );
  const groupOtherDebtRows = useMemo(
    () =>
      groupDebtRows.filter(
        (row) =>
          row.from.userId !== currentUserId && row.to.userId !== currentUserId,
      ),
    [groupDebtRows, currentUserId],
  );
  const groupHasSingleCounterparty = groupMyDebtRows.length === 1;

  const { data: sharedGroupTabs } = useQuery({
    ...sharedGroupTabsQuery(tabIdOrEmpty),
    enabled: !!tabIdOrEmpty && tab?.isDirect === true,
  });

  const [settleUpOpen, setSettleUpOpen] = useState(false);
  const [remindOpen, setRemindOpen] = useState(false);

  const [infiniteRef] = useInfiniteScroll({
    loading: isLoadingMoreExpenses,
    hasNextPage:
      expenseFilter === "settlements" && !debouncedSearch
        ? false
        : (hasMoreExpenses ?? false),
    onLoadMore: fetchNextExpenses,
    // Wait for a manual retry, or a visible sentinel would refire forever.
    disabled: loadMoreExpensesError,
    rootMargin: "0px 0px 200px 0px",
  });

  const membersByUserId = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        email: string;
        name: string | null;
        username?: string | null;
      }
    >();
    for (const m of tab?.members ?? []) {
      map.set(m.userId, m.user);
    }
    return map;
  }, [tab?.members]);
  // Stable references: the expenses chart re-runs (and re-animates) whenever
  // these change identity.
  /** Looks up a member by user id, or a placeholder by participant id. */
  const getMemberUser = useCallback(
    (id: string) => {
      const member = membersByUserId.get(id);
      if (member) return member;
      const participant = tab?.participants?.find((p) => p.id === id);
      return { id, name: participant?.displayName ?? null };
    },
    [membersByUserId, tab?.participants],
  );
  const tabParticipants = useMemo(
    () => tab?.participants ?? EMPTY_PARTICIPANTS,
    [tab?.participants],
  );
  const otherMember = tab?.members?.find(
    (m) => m.userId !== currentUserId,
  )?.user;
  const currentUserParticipantId = useMemo(
    () =>
      tab?.participants?.find((p) => p.userId === currentUserId)?.id ?? null,
    [tab?.participants, currentUserId],
  );
  const navTitle = tab
    ? tab.isDirect && otherMember
      ? `Tab with ${getDisplayName(otherMember, currentUserId)}`
      : tab.name
    : "";
  const avatarUserIds = useMemo(
    () =>
      (tab?.members ?? [])
        .filter((m) => m.userId !== currentUserId)
        .map((m) => m.userId),
    [tab?.members, currentUserId],
  );
  const avatarDisplayName =
    tab?.isDirect && otherMember
      ? getDisplayName(otherMember, currentUserId)
      : undefined;

  const filteredSettlements = useMemo(() => {
    if (debouncedSearch) return [];
    const list = settlements ?? [];
    if (expenseFilter === "owed" || expenseFilter === "owe") return [];
    if (expenseFilter === "settlements") return list;
    if (expenseFilter === "all") return list;
    return list.filter((s) => {
      if (expenseFilter === "involved") {
        if (s.fromUserId === currentUserId || s.toUserId === currentUserId) {
          return true;
        }
        if (
          currentUserParticipantId &&
          (s.fromParticipantId === currentUserParticipantId ||
            s.toParticipantId === currentUserParticipantId)
        ) {
          return true;
        }
        return false;
      }
      return true;
    });
  }, [
    settlements,
    expenseFilter,
    currentUserId,
    currentUserParticipantId,
    debouncedSearch,
  ]);

  const expensesAndSettlements = useMemo(() => {
    const time = (d: Date | string) => toEntryDate(d).getTime();
    return [
      ...(expenses ?? []).map((e) => ({
        ...e,
        type: "expense" as const,
        date: e.expenseDate,
      })),
      ...filteredSettlements.map((s) => ({
        ...s,
        type: "settlement" as const,
        date: s.settlementDate,
      })),
    ].sort(
      (a, b) =>
        time(b.date) - time(a.date) || time(b.createdAt) - time(a.createdAt),
    );
  }, [expenses, filteredSettlements]);

  const shownExpenseIds = useMemo(
    () =>
      expensesData && !tabPending
        ? expensesAndSettlements.flatMap((i) =>
            i.type === "expense" ? [i.id] : [],
          )
        : undefined,
    [expensesData, tabPending, expensesAndSettlements],
  );
  const highlightedExpenseIds = useAddedExpenseHighlight(
    shownExpenseIds,
    !expensesFetching,
    {
      hasMore: !!hasMoreExpenses,
      loadMore: () => void fetchNextExpenses(),
    },
  );

  // A failed query only matters while the current filter/search shows its rows.
  const settlementsFailed =
    settlementsError &&
    !debouncedSearch &&
    expenseFilter !== "owed" &&
    expenseFilter !== "owe";
  const expensesMissing = expensesEnabled && expensesError && !expensesData;
  const expensesStale =
    expensesEnabled &&
    expensesError &&
    !!expensesData &&
    !loadMoreExpensesError;
  const listUnavailable =
    expensesMissing ||
    (settlementsFailed &&
      !settlements &&
      !expensesLoading &&
      expensesAndSettlements.length === 0);
  const retryList = () => {
    if (expensesMissing) {
      void queryClient.resetQueries({ queryKey: expenseListOptions.queryKey });
    } else if (expensesStale) {
      void refetchExpenses();
    }
    if (settlementsFailed) void refetchSettlements();
  };
  const listErrorMessage =
    settlementsFailed && !settlements
      ? "Couldn't load settlements"
      : settlementsFailed && expensesStale
        ? "Couldn't refresh this tab"
        : settlementsFailed
          ? "Couldn't refresh settlements"
          : "Couldn't refresh expenses";

  useEffect(() => {
    if (!tab) return;
    setNavTitle?.({
      title: navTitle,
      backHref: tab.isDirect ? "/friends" : "/tabs",
      avatarUserIds,
      avatarDisplayName,
    });
  }, [setNavTitle, navTitle, tab, avatarUserIds, avatarDisplayName]);

  if (!tabIdOrEmpty) return null;

  if (tabPending) {
    return <TabPageSkeleton />;
  }

  if (!tab) {
    return (
      <div className="flex min-h-[200px] flex-col items-center justify-center gap-4 p-4">
        <p className="text-muted-foreground">
          Tab not found or you don't have access
        </p>
        <Button variant="outline" asChild>
          <Link to="/tabs">Go back</Link>
        </Button>
      </div>
    );
  }

  const otherMemberUserId =
    tab.members.find((m) => m.userId !== currentUserId)?.userId ?? "";
  const friendDisplayName = otherMember
    ? getDisplayName(otherMember, currentUserId)
    : "Friend";

  let directMyNet = 0;
  if (tab.isDirect && balances && balances.length > 0) {
    const mine = balances.find((b) => b.userId === currentUserId);
    if (mine !== undefined) {
      directMyNet = mine.amount;
    } else {
      const otherRows = balances.filter((b) => b.userId !== currentUserId);
      if (otherRows.length === 1 && tab.members.length === 2) {
        directMyNet = -otherRows[0].amount;
      }
    }
  }

  return (
    <div className="p-4">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex gap-2 overflow-x-auto overflow-y-hidden -mx-1 px-1 app-scroll-hide">
          {!tab.isDirect && avatarUserIds.length > 0 && (
            <Button
              variant="secondary"
              className="shrink-0 justify-center gap-2 min-w-28"
              asChild
            >
              <Link to={`/tabs/${tabIdOrEmpty}/members`}>
                <UserPlus className="h-4 w-4" />
                Members
              </Link>
            </Button>
          )}
          <Dialog open={settleUpOpen} onOpenChange={setSettleUpOpen}>
            <DialogTrigger asChild>
              <Button
                variant="positive"
                className="shrink-0 justify-center gap-2 min-w-28"
              >
                <Wallet className="h-4 w-4" />
                Settle
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-[90vw] rounded-xl">
              <DialogHeader>
                <DialogTitle>Settle up</DialogTitle>
                <DialogDescription>
                  Record a payment between tab members
                </DialogDescription>
              </DialogHeader>
              {settleUpOpen ? (
                <SettleUpForm
                  tabId={tabIdOrEmpty}
                  currentUserId={currentUserId}
                  participants={tab.participants ?? []}
                  balances={balances ?? []}
                  tabCurrency={tabCurrency}
                  onSuccess={() => setSettleUpOpen(false)}
                />
              ) : null}
            </DialogContent>
          </Dialog>
        </div>

        {!tab.isDirect && avatarUserIds.length === 0 && (
          <div className="rounded-lg border border-border bg-muted/50 p-4">
            <p className="mb-3 text-sm text-muted-foreground">
              Add friends or invite members to this tab to start splitting
              expenses
            </p>
            <Button
              variant="default"
              className="w-full justify-center gap-2"
              asChild
            >
              <Link to={`/tabs/${tabIdOrEmpty}/members`}>
                <UserPlus className="h-4 w-4" />
                Invite members
              </Link>
            </Button>
          </div>
        )}
        {tab.isDirect && (sharedGroupTabs?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-base font-medium mb-2">Shared tabs</h2>
            <Card>
              <CardContent className="divide-y divide-border p-0">
                {sharedGroupTabs!.map((st) => {
                  const allMemberIds = st.memberUserIds ?? [];
                  const currentUserFirst =
                    allMemberIds.length > 0
                      ? [
                          currentUserId,
                          ...allMemberIds.filter((id) => id !== currentUserId),
                        ]
                      : [];
                  const hasExtra = currentUserFirst.length > 3;
                  const displayMemberIds = hasExtra
                    ? currentUserFirst.slice(0, 2)
                    : currentUserFirst.slice(0, 3);
                  const extraCount = hasExtra ? currentUserFirst.length - 2 : 0;
                  const sharedBalance = st.balance ?? 0;
                  const sharedCurrency = st.currency ?? "USD";
                  const sharedBalanceText =
                    sharedBalance > 0
                      ? `You're owed ${formatAmount(sharedBalance, sharedCurrency)}`
                      : sharedBalance < 0
                        ? `You owe ${formatAmount(Math.abs(sharedBalance), sharedCurrency)}`
                        : "Settled";

                  return (
                    <Link
                      key={st.id}
                      to={`/tabs/${st.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/50"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="min-w-0 truncate font-medium">
                          {st.name}
                        </span>
                        {displayMemberIds.length > 0 && (
                          <div className="flex shrink-0 -space-x-2">
                            {displayMemberIds.map((userId) => (
                              <UserAvatar
                                key={userId}
                                userId={userId}
                                size="xs"
                                className="ring-2 ring-background"
                              />
                            ))}
                            {extraCount > 0 && (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[10px] font-medium ring-2 ring-background">
                                +{extraCount}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={
                            sharedBalance > 0
                              ? "max-w-36 truncate text-right text-xs font-medium text-positive"
                              : sharedBalance < 0
                                ? "max-w-36 truncate text-right text-xs font-medium text-negative"
                                : "max-w-36 truncate text-right text-xs text-muted-foreground"
                          }
                        >
                          {sharedBalanceText}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </div>
                    </Link>
                  );
                })}
              </CardContent>
            </Card>
          </section>
        )}
        <section>
          <h2 className="text-base font-medium mb-2">Balances</h2>
          <Card>
            <CardContent className="p-4">
              {balancesPending ? (
                <BalancesRowsSkeleton />
              ) : !balances || balances.length === 0 ? (
                <p className="text-muted-foreground text-sm">No balances yet</p>
              ) : tab.isDirect ? (
                <div className="flex items-center gap-4 text-sm justify-between">
                  {directMyNet > 0 ? (
                    <>
                      <div className="flex items-center gap-2 flex-wrap">
                        <UserAvatar
                          userId={otherMemberUserId}
                          size="sm"
                          className="shrink-0"
                        />
                        <span className="min-w-0">
                          <span className="text-foreground">
                            {friendDisplayName}
                          </span>{" "}
                          <span className="text-muted-foreground">
                            owes you
                          </span>{" "}
                          <span className="font-medium text-positive tabular-nums">
                            {formatAmount(directMyNet, tabCurrency)}
                          </span>
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 w-fit"
                        onClick={() => setRemindOpen(true)}
                      >
                        Remind
                      </Button>
                    </>
                  ) : directMyNet < 0 ? (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="shrink-0 text-muted-foreground">
                        You owe
                      </span>
                      <UserAvatar
                        userId={otherMemberUserId}
                        size="sm"
                        className="shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="font-medium">{friendDisplayName}</span>{" "}
                        <span className="font-medium tabular-nums text-negative">
                          {formatAmount(Math.abs(directMyNet), tabCurrency)}
                        </span>
                      </span>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">Settled up</p>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {groupMyNet !== 0 && groupHasSingleCounterparty ? (
                    (() => {
                      const row = groupMyDebtRows[0];
                      const toIsMe = row.to.userId === currentUserId;
                      const counterparty = toIsMe ? row.from : row.to;
                      const amountText = formatAmount(row.amount, tabCurrency);
                      return (
                        <div className="flex items-center gap-2 text-sm flex-wrap">
                          {!toIsMe && (
                            <span className="shrink-0 text-muted-foreground">
                              You owe
                            </span>
                          )}
                          <UserAvatar
                            userId={balanceAvatarSeed(counterparty)}
                            size="sm"
                            className="shrink-0"
                          />
                          <span className="min-w-0">
                            <span className="font-medium">
                              {balancePartyLabel(counterparty, currentUserId)}
                            </span>{" "}
                            {toIsMe && (
                              <span className="text-muted-foreground">
                                owes you
                              </span>
                            )}{" "}
                            <span
                              className={
                                toIsMe
                                  ? "font-medium tabular-nums text-positive"
                                  : "font-medium tabular-nums text-negative"
                              }
                            >
                              {amountText}
                            </span>
                          </span>
                        </div>
                      );
                    })()
                  ) : groupMyNet > 0 ? (
                    <p className="text-positive text-base font-medium tabular-nums">
                      You are owed {formatAmount(groupMyNet, tabCurrency)}
                    </p>
                  ) : groupMyNet < 0 ? (
                    <p className="text-negative text-base font-medium tabular-nums">
                      You owe {formatAmount(Math.abs(groupMyNet), tabCurrency)}
                    </p>
                  ) : groupDebtRows.length === 0 ? (
                    <p className="text-muted-foreground text-sm">Settled up</p>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      You&apos;re settled up
                    </p>
                  )}
                  {(groupHasSingleCounterparty
                    ? groupOtherDebtRows
                    : groupDebtRows
                  ).length > 0 && (
                    <ul className="space-y-2">
                      {(groupHasSingleCounterparty
                        ? groupOtherDebtRows
                        : groupDebtRows
                      ).map((row) => {
                        const fromIsMe = row.from.userId === currentUserId;
                        const toIsMe = row.to.userId === currentUserId;
                        const amountText = formatAmount(
                          row.amount,
                          tabCurrency,
                        );

                        if (toIsMe) {
                          return (
                            <li
                              key={`${row.fromParticipantId}-${row.toParticipantId}`}
                              className="flex items-center gap-2 text-sm text-muted-foreground"
                            >
                              <UserAvatar
                                userId={balanceAvatarSeed(row.from)}
                                size="xs"
                                className="shrink-0"
                              />
                              <span className="min-w-0">
                                <span className="text-foreground">
                                  {balancePartyLabel(row.from, currentUserId)}
                                </span>{" "}
                                owes you{" "}
                                <span className="font-medium tabular-nums text-positive">
                                  {amountText}
                                </span>
                              </span>
                            </li>
                          );
                        }

                        if (fromIsMe) {
                          return (
                            <li
                              key={`${row.fromParticipantId}-${row.toParticipantId}`}
                              className="flex items-center gap-2 text-sm text-muted-foreground"
                            >
                              <UserAvatar
                                userId={balanceAvatarSeed(row.to)}
                                size="xs"
                                className="shrink-0"
                              />
                              <span className="min-w-0">
                                You owe{" "}
                                <span className="text-foreground">
                                  {balancePartyLabel(row.to, currentUserId)}
                                </span>{" "}
                                <span className="font-medium tabular-nums text-negative">
                                  {amountText}
                                </span>
                              </span>
                            </li>
                          );
                        }

                        return (
                          <li
                            key={`${row.fromParticipantId}-${row.toParticipantId}`}
                            className="flex items-center gap-2 text-sm text-muted-foreground"
                          >
                            <UserAvatar
                              userId={balanceAvatarSeed(row.from)}
                              size="xs"
                              className="shrink-0"
                            />
                            <span className="min-w-0">
                              <span className="text-foreground">
                                {balancePartyLabel(row.from, currentUserId)}
                              </span>{" "}
                              owes{" "}
                              <span className="text-foreground">
                                {balancePartyLabel(row.to, currentUserId)}
                              </span>{" "}
                              <span className="font-medium tabular-nums">
                                {amountText}
                              </span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        <TabExpensesChart
          tabId={tabIdOrEmpty}
          tabCurrency={tabCurrency}
          currentUserId={currentUserId}
          getMemberUser={getMemberUser}
          participants={tabParticipants}
        />

        {tab.isDirect && (
          <PaymentReminderDialog
            open={remindOpen}
            onOpenChange={setRemindOpen}
            friendTabId={tabIdOrEmpty}
            friendDisplayName={friendDisplayName}
            senderLabel={session?.user?.name?.trim() || "You"}
            amountDisplay={formatAmount(Math.max(0, directMyNet), tabCurrency)}
          />
        )}

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            {searchOpen ? (
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      closeSearch();
                    }
                  }}
                  placeholder="Search expenses"
                  aria-label="Search expenses"
                  autoFocus
                  className="h-8 pl-8 pr-8 text-xs"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-0.5 top-1/2 size-7 -translate-y-1/2"
                  onClick={closeSearch}
                  aria-label="Close search"
                >
                  <X className="size-4" />
                </Button>
              </div>
            ) : (
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-foreground">
                  Expenses
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  All expenses and settlements in this tab
                </p>
              </div>
            )}
            <div className="flex shrink-0 items-center gap-1.5">
              {!searchOpen && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-8 border-input bg-input-bg shadow-sm hover:bg-input-bg"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Search expenses"
                >
                  <Search className="size-4 opacity-70" />
                </Button>
              )}
              <Select
                value={expenseFilter}
                onValueChange={(v) =>
                  setExpenseFilter(
                    v as "all" | "involved" | "owed" | "owe" | "settlements",
                  )
                }
              >
                <SelectTrigger className="w-fit max-w-34 h-8 text-xs">
                  <SortDesc className="h-4 w-4 shrink-0 opacity-70 mr-1" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="involved">I'm involved</SelectItem>
                  <SelectItem value="owed">I'm owed</SelectItem>
                  <SelectItem value="owe">I owe</SelectItem>
                  <SelectItem value="settlements">Settlements</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {!listUnavailable && (expensesStale || settlementsFailed) && (
            <QueryErrorInline
              message={listErrorMessage}
              onRetry={retryList}
              retrying={
                (expensesStale && expensesFetching) ||
                (settlementsFailed && settlementsFetching)
              }
            />
          )}
          {listUnavailable ? (
            <QueryErrorCard onRetry={retryList} />
          ) : expensesLoading ||
            (settlementsLoading && !debouncedSearch) ? (
            <ExpenseListSkeleton />
          ) : expensesAndSettlements.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground text-sm">
              {debouncedSearch
                ? "No expenses match your search"
                : expenseFilter === "all"
                  ? "No expenses or settlements yet"
                  : expenseFilter === "settlements"
                    ? "No settlements yet"
                    : "No expenses or settlements match this filter"}
            </p>
          ) : (
            <StaggerList
              listId={`tab:${tabIdOrEmpty}`}
              className="flex flex-col gap-4"
            >
              {expensesAndSettlements.map((item, i) => {
                return item.type === "expense" ? (
                  <StaggerItem
                    key={`exp-${item.id}`}
                    index={i}
                  >
                    <Link
                      to={`/tabs/${tabIdOrEmpty}/expenses/${item.id}`}
                      data-expense-id={item.id}
                      // Clear the top bar and the bottom bar when scrolled to after adding.
                      className="block scroll-mt-[calc(var(--app-bar-height)+var(--safe-top)+1rem)] scroll-mb-[calc(var(--app-nav-body-height)+var(--safe-bottom)+1rem)]"
                    >
                      <AnimatedCard
                        className={cn(
                          "rounded-lg transition-shadow duration-700",
                          highlightedExpenseIds.has(item.id) &&
                            "ring-2 ring-primary ring-offset-2 ring-offset-background",
                        )}
                      >
                        <TabExpenseCard
                          expense={item as unknown as Expense}
                          tabCurrency={tabCurrency}
                          tabId={tabIdOrEmpty}
                          isDirect={!!tab?.isDirect}
                          currentUserId={currentUserId}
                          currentUserParticipantId={currentUserParticipantId}
                          getMemberUser={getMemberUser}
                        />
                      </AnimatedCard>
                    </Link>
                  </StaggerItem>
                ) : (
                  <StaggerItem
                    key={`set-${item.id}`}
                    index={i}
                  >
                    <Link to={`/tabs/${tabIdOrEmpty}/settlements/${item.id}`}>
                      <AnimatedCard>
                        <TabSettlementCard
                          settlement={item}
                          tabCurrency={tabCurrency}
                          currentUserId={currentUserId}
                        />
                      </AnimatedCard>
                    </Link>
                  </StaggerItem>
                );
              })}
              {isLoadingMoreExpenses && <ExpenseListSkeleton count={2} />}
              {expensesEnabled &&
                loadMoreExpensesError &&
                !isLoadingMoreExpenses && (
                  <QueryErrorInline
                    message="Couldn't load more expenses"
                    onRetry={() => void fetchNextExpenses()}
                    retrying={expensesFetching}
                  />
                )}
              {hasMoreExpenses && <div ref={infiniteRef} className="h-1" />}
            </StaggerList>
          )}
        </section>
      </div>
    </div>
  );
}
