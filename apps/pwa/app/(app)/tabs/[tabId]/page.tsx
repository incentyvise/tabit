import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightLeft, Receipt, Settings } from "lucide-react";
import useInfiniteScroll from "react-infinite-scroll-hook";
import { EmptyState } from "@/components/empty-state";
import { Face, FaceGroup } from "@/components/face";
import { FeedSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard, QueryErrorInline } from "@/components/query-error";
import { BackButton, Screen, ScreenHeader } from "@/components/screen";
import { useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ADD_EXPENSE_FROM } from "@/lib/expense-added";
import { formatAmount } from "@/lib/format-amount";
import { Link, useLocation, useParams } from "@/lib/navigation";
import { balancesQuery } from "@/lib/queries";
import { debtRows, myNet } from "@/lib/tab-debts";
import { cn } from "@/lib/utils";
import { BalancesSheet } from "./balances-sheet";
import { FriendPanel } from "./friend-panel";
import { QuickLinks } from "./quick-links";
import { SettleSheet } from "./settle-sheet";
import { TabFeed } from "./tab-feed";
import { useAddedExpenseHighlight } from "./use-added-expense-highlight";
import { TabNotFound } from "./tab-screen";
import { useTab, type TabView } from "./use-tab";
import { useTabFeed } from "./use-tab-feed";

/** A tab with only you in it. */
const isAlone = (view: TabView) => view.current.length <= 1;

export function TabPage() {
  const { tabId = "" } = useParams<{ tabId: string }>();
  const view = useTab(tabId);
  const { tab, query, userId, friend, currency } = view;
  const balancesResult = useQuery(balancesQuery(tabId));
  const balances = balancesResult.data;
  const balancesMissing =
    !balances && (balancesResult.isError || balancesResult.fetchStatus === "paused");
  const feed = useTabFeed(tabId, userId);

  const debts = useMemo(
    () => debtRows(balances ?? [], currency, userId),
    [balances, currency, userId],
  );
  const net = useMemo(() => {
    if (!balances) return undefined;
    const mine = myNet(balances, userId);
    // Before your first entry only the friend may have a balance here.
    if (mine === 0 && friend && !balances.some((b) => b.userId === userId)) {
      return -(balances.find((b) => b.userId === friend.userId)?.amount ?? 0);
    }
    return mine;
  }, [balances, userId, friend]);

  const loadedIds = useMemo(
    () =>
      feed.loading || !tab
        ? undefined
        : feed.entries.flatMap((e) => (e.type === "expense" ? [e.id] : [])),
    [feed.loading, tab, feed.entries],
  );
  const highlighted = useAddedExpenseHighlight(loadedIds, !feed.fetching, {
    hasMore: feed.hasMore,
    loadMore: feed.loadMore,
  });

  const [sentinelRef, { rootRef }] = useInfiniteScroll({
    loading: feed.loadingMore,
    hasNextPage: feed.hasMore,
    onLoadMore: feed.loadMore,
    // Wait for a manual retry, or a visible sentinel would refire forever.
    disabled: feed.loadMoreFailed,
    rootMargin: "600px 0px 0px 0px",
  });
  if (query.isError && !tab) {
    return (
      <Screen header={<ScreenHeader left={<BackButton href="/tabs" />} />}>
        <QueryErrorCard title="We couldn’t load this tab" onRetry={() => void query.refetch()} />
      </Screen>
    );
  }
  if (!tab && query.isSuccess) {
    return (
      <Screen header={<ScreenHeader left={<BackButton href="/tabs" />} />}>
        <TabNotFound />
      </Screen>
    );
  }

  const alone = !!tab && isAlone(view) && !feed.loading && feed.entries.length === 0;

  return (
    <Screen
      header={
        friend ? (
          <FriendPanel view={view} friend={friend} net={net} />
        ) : (
          <GroupHeader
            view={view}
            net={net}
            debts={debts}
            alone={alone}
            missing={balancesMissing}
            onRetry={() => void balancesResult.refetch()}
          />
        )
      }
      footer={tab && !alone && <Composer tabId={tabId} friendName={friend?.name} />}
      // Upside down: opens at the newest, and older ones load in above it
      // without moving what's on screen.
      className={alone ? undefined : "flex flex-col-reverse"}
      bodyRef={rootRef}
    >
      {alone ? (
        <NobodyElse tabId={tabId} />
      ) : (
        <div className="flex min-w-0 flex-col gap-[7px] px-3.5 pb-3 pt-1">
          {feed.hasMore && <div ref={sentinelRef} className="h-px" />}
          {feed.loadingMore && <FeedSkeleton count={2} />}
          {feed.loadMoreFailed && !feed.loadingMore && (
            <QueryErrorInline message="Couldn’t load older entries" onRetry={feed.loadMore} />
          )}
          {feed.missing ? (
            <QueryErrorCard
              title="We couldn’t load the expenses"
              onRetry={feed.retry}
            />
          ) : feed.loading || !tab ? (
            <FeedSkeleton />
          ) : feed.entries.length === 0 ? (
            <EmptyState icon={Receipt} title="Nothing here yet">
              {friend
                ? `Add the first thing you and ${friend.name} split.`
                : "Add the first thing you split."}
            </EmptyState>
          ) : (
            <TabFeed entries={feed.entries} view={view} oldestFirst highlighted={highlighted} />
          )}
          {feed.stale && (
            <QueryErrorInline
              message="Couldn’t refresh this tab"
              onRetry={feed.retry}
              retrying={feed.retrying}
            />
          )}
        </div>
      )}
    </Screen>
  );
}

function GroupHeader({
  view,
  net,
  debts,
  alone,
  missing,
  onRetry,
}: {
  view: TabView;
  net: number | undefined;
  debts: ReturnType<typeof debtRows>;
  alone: boolean;
  /** The balances failed to load, with none kept from before. */
  missing: boolean;
  onRetry: () => void;
}) {
  const { tab, others, current, currency, title } = view;
  const tabId = tab?.id ?? "";
  const balancesSheet = useSheet("balances");
  const settleSheet = useSheet("settle");
  const nothingOwed = debts.mine.length === 0 && debts.others.length === 0;

  return (
    <>
      <ScreenHeader
        left={<BackButton href="/tabs" />}
        icon={
          others.length > 0 ? (
            <FaceGroup people={others.map((p) => p.person)} size={38} />
          ) : (
            current[0] && <Face person={current[0].person} size={38} />
          )
        }
        title={tab ? title : <Skeleton className="h-5 w-32 rounded-full" />}
        subtitle={
          !tab ? undefined : isAlone(view) ? "Just you so far" : current.map((p) => p.name).join(", ")
        }
        right={
          <Button asChild variant="ghost" size="icon" className="text-foreground [&_svg]:size-[22px]">
            <Link to={`/tabs/${tabId}/manage`} aria-label="Manage tab">
              <Settings />
            </Link>
          </Button>
        }
      />
      {tab?.archivedAt && (
        <p className="px-5 pb-1 text-sm text-muted-foreground">
          Archived. A new expense brings it back.
        </p>
      )}
      {!alone && (
        <>
          {missing ? (
            <div className="mx-3.5 mt-1">
              <QueryErrorInline message="Couldn’t load the balances" onRetry={onRetry} />
            </div>
          ) : (
            <BalanceBar
              net={net}
              currency={currency}
              nothingOwed={nothingOwed}
              onOpen={balancesSheet.show}
              onSettle={settleSheet.show}
            />
          )}
          <QuickLinks tabId={tabId}>
            <button type="button" onClick={balancesSheet.show}>
              <ArrowRightLeft /> Balances
            </button>
          </QuickLinks>
        </>
      )}
      <BalancesSheet
        sheet={balancesSheet}
        view={view}
        mine={debts.mine}
        others={debts.others}
        state={missing ? "missing" : net === undefined ? "loading" : "ready"}
        onRetry={onRetry}
        onSettle={settleSheet.swap}
      />
      <SettleSheet sheet={settleSheet} view={view} mine={debts.mine} others={debts.others} />
    </>
  );
}

function BalanceBar({
  net,
  currency,
  nothingOwed,
  onOpen,
  onSettle,
}: {
  net: number | undefined;
  currency: string;
  nothingOwed: boolean;
  onOpen: () => void;
  onSettle: () => void;
}) {
  if (net === undefined) {
    return <Skeleton className="mx-3.5 mt-1 h-[74px] rounded-3xl" />;
  }
  const even = Math.abs(net) < 0.005;
  const amount = formatAmount(Math.abs(net), currency);
  return (
    <div
      className={cn(
        "mx-3.5 mt-1 flex shrink-0 items-center rounded-3xl py-2.5 pl-[18px] pr-3",
        even ? "bg-card" : net > 0 ? "bg-positive-panel" : "bg-negative-panel",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-link"
      >
        <span
          className={cn(
            "block text-sm",
            even
              ? "text-muted-foreground"
              : net > 0
                ? "text-positive-label"
                : "text-negative-label",
          )}
        >
          {even ? (nothingOwed ? "In this tab" : "For you") : net > 0 ? "You’re owed" : "You owe"}
        </span>
        <span
          className={cn(
            "block truncate font-display font-semibold leading-tight",
            !even && amount.length <= 11 ? "text-[30px]" : "text-2xl",
          )}
        >
          {even ? "All settled" : amount}
        </span>
      </button>
      {!nothingOwed && (
        <Button variant={even ? "quiet" : net > 0 ? "positive" : "default"} onClick={onSettle}>
          Settle up
        </Button>
      )}
    </div>
  );
}

/** Looks like the box of a chat; opens the add page, in words or as a form. */
function Composer({ tabId, friendName }: { tabId: string; friendName?: string }) {
  const { pathname } = useLocation();
  // Remembered so saving can go back to this page instead of stacking a copy.
  const state = { [ADD_EXPENSE_FROM]: pathname } as object;
  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-border px-3.5 pb-[max(0.625rem,var(--safe-bottom))] pt-2.5">
      <Link
        to={`/expense/new?tabId=${encodeURIComponent(tabId)}&mode=write`}
        state={state}
        className="flex h-[50px] min-w-0 flex-1 items-center rounded-full bg-card px-[18px] text-muted-foreground focus-visible:outline-2 focus-visible:outline-link"
      >
        <span className="truncate">
          {friendName ? `Add something with ${friendName}` : "Add an expense"}
        </span>
      </Link>
      <Button asChild variant="quiet">
        <Link to={`/expense/new?tabId=${encodeURIComponent(tabId)}&mode=form`} state={state}>
          Form
        </Link>
      </Button>
    </div>
  );
}

function NobodyElse({ tabId }: { tabId: string }) {
  return (
    <EmptyState
      className="pt-16"
      title="Who’s coming?"
      action={
        <>
          <Button asChild size="lg">
            <Link to={`/tabs/${tabId}/invite`}>Invite people</Link>
          </Button>
          <Button asChild size="lg" variant="quiet">
            <Link to={`/tabs/${tabId}/members?add=1`}>Add by name</Link>
          </Button>
        </>
      }
    >
      Add friends, or people by name if they don’t have Tab yet.
    </EmptyState>
  );
}
