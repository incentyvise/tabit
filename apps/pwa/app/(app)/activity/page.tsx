import { useMemo, type ReactNode } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Activity, Banknote, GitMerge, Users } from "lucide-react";
import useInfiniteScroll from "react-infinite-scroll-hook";
import { EmptyState } from "@/components/empty-state";
import { Face } from "@/components/face";
import { McpSourceBadge } from "@/components/mcp-source-badge";
import { RowsSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard, QueryErrorInline } from "@/components/query-error";
import { IconBubble, Row, SignedAmount } from "@/components/rows";
import { Screen, SectionTitle } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { groupByDay } from "@/lib/activity-days";
import { authClient } from "@/lib/auth-client";
import { getDisplayName } from "@/lib/display-name";
import type { ActivityItem } from "@/lib/domain-types";
import { formatAmount, formatAmountWithCurrencyCode } from "@/lib/format-amount";
import { Link } from "@/lib/navigation";
import { activityQuery } from "@/lib/queries";

export function ActivityPage() {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id ?? "";
  const {
    data,
    isError,
    isFetching,
    isFetchNextPageError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({ ...activityQuery(), enabled: !!userId });

  const days = useMemo(() => {
    const seen = new Set<string>();
    const items = (data?.pages ?? [])
      .flatMap((p) => p.items as ActivityItem[])
      .filter((item) => {
        const key = `${item.type}:${item.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    return groupByDay(items);
  }, [data]);

  const [sentinelRef] = useInfiniteScroll({
    loading: isFetchingNextPage,
    hasNextPage: hasNextPage ?? false,
    onLoadMore: fetchNextPage,
    // Wait for a manual retry, or a visible sentinel would refire forever.
    disabled: isFetchNextPageError,
    rootMargin: "0px 0px 400px 0px",
  });

  return (
    <Screen
      className="pb-6"
      header={
        <header className="flex min-h-[54px] shrink-0 items-center px-5">
          <h1 className="font-display text-[23px] font-semibold">Activity</h1>
        </header>
      }
    >
      {isError && data && !isFetchNextPageError && (
        <div className="px-4 pt-1">
          <QueryErrorInline
            message="Couldn’t refresh activity"
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        </div>
      )}
      {isError && !data ? (
        <QueryErrorCard
          title="We couldn’t load your activity"
          onRetry={() => void refetch()}
        />
      ) : !data ? (
        <RowsSkeleton className="mt-3" />
      ) : days.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="Nothing here yet"
          action={
            <Button asChild size="lg">
              <Link to="/expense/new">Add an expense</Link>
            </Button>
          }
        >
          Expenses and payments from all your tabs show up here.
        </EmptyState>
      ) : (
        days.map(({ label, items }) => (
          <section key={label}>
            <SectionTitle className="px-5">{label}</SectionTitle>
            {items.map((item) => (
              <ActivityRow key={`${item.type}:${item.id}`} item={item} userId={userId} />
            ))}
          </section>
        ))
      )}
      {isFetchingNextPage && <RowsSkeleton count={2} />}
      {isFetchNextPageError && !isFetchingNextPage && (
        <div className="px-4 pt-3">
          <QueryErrorInline
            message="Couldn’t load more activity"
            onRetry={() => void fetchNextPage()}
          />
        </div>
      )}
      {hasNextPage && <div ref={sentinelRef} className="h-1" />}
    </Screen>
  );
}

/** "with Maya" in a friend's tab, "in Lisbon weekend" in a group. */
function place(item: ActivityItem): string {
  return item.tabIsDirect && item.directOtherUser
    ? `with ${getDisplayName(item.directOtherUser)}`
    : `in ${item.tabName}`;
}

function ActivityRow({ item, userId }: { item: ActivityItem; userId: string }) {
  if (item.type === "placeholder_merge") {
    return (
      <Row
        to={`/tabs/${item.tabId}`}
        icon={<IconBubble icon={GitMerge} />}
        title={`${item.placeholderDisplayName} is now ${item.targetDisplayName}`}
        subtitle={`Merged ${place(item)} by ${getDisplayName(
          {
            id: item.performedByUserId,
            name: item.performedByName,
            username: item.performedByUsername,
            email: item.performedByEmail,
          },
          userId,
        ).replace(/^You$/, "you")}`}
      />
    );
  }

  const converted = (original: number | null, currency: string | null): ReactNode =>
    original != null &&
    currency &&
    currency !== item.tabCurrency && (
      <span className="block text-sm font-normal text-muted-foreground">
        {formatAmountWithCurrencyCode(original, currency)}
      </span>
    );

  if (item.type === "settlement") {
    const from = getDisplayName(
      {
        id: item.fromUserId ?? undefined,
        name: item.fromUserName,
        username: item.fromUserUsername,
        email: item.fromUserEmail,
      },
      userId,
    );
    const to = getDisplayName(
      {
        id: item.toUserId ?? undefined,
        name: item.toUserName,
        username: item.toUserUsername,
        email: item.toUserEmail,
      },
      userId,
    );
    return (
      <Row
        to={`/tabs/${item.tabId}/settlements/${item.id}`}
        icon={<IconBubble icon={Banknote} tone="positive" />}
        title={`${from} paid ${to.replace(/^You$/, "you")}`}
        subtitle={
          <>
            Settled up {place(item)} <McpSourceBadge client={item.viaMcpClient} />
          </>
        }
        right={
          <span className="text-right font-semibold">
            {formatAmount(item.amount, item.tabCurrency)}
            {converted(item.originalAmount, item.settlementCurrency)}
          </span>
        }
      />
    );
  }

  const youPaid = item.paidById === userId;
  const share = item.yourShare ?? 0;
  const forYou = youPaid ? item.amount - share : -share;
  const payer = getDisplayName(
    {
      id: item.paidById ?? undefined,
      name: item.paidByName,
      username: item.paidByUsername,
      email: item.paidByEmail,
    },
    userId,
  );
  return (
    <Row
      to={`/tabs/${item.tabId}/expenses/${item.id}`}
      className={item.deletedAt ? "opacity-60" : undefined}
      icon={
        item.paidById || item.paidByParticipantId ? (
          <Face
            size={40}
            person={{
              id: item.paidById ?? item.paidByParticipantId!,
              name: item.paidByName,
              placeholder: !item.paidById,
            }}
          />
        ) : (
          <IconBubble icon={Users} />
        )
      }
      title={item.description}
      subtitle={
        <>
          {item.deletedAt && "Deleted · "}
          {payer} paid {formatAmount(item.amount, item.tabCurrency)} {place(item)}{" "}
          <McpSourceBadge client={item.viaMcpClient} />
        </>
      }
      right={
        <span className="text-right">
          {item.deletedAt ? (
            <span className="text-muted-foreground line-through">
              {formatAmount(item.amount, item.tabCurrency)}
            </span>
          ) : (
            <SignedAmount
              amount={forYou}
              currency={item.tabCurrency}
              settledLabel="Not yours"
            />
          )}
          {converted(item.originalAmount, item.expenseCurrency)}
        </span>
      }
    />
  );
}
