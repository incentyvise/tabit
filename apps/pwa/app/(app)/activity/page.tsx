import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import useInfiniteScroll from "react-infinite-scroll-hook";
import { EmptyState } from "@/components/empty-state";
import { RowsSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard, QueryErrorInline } from "@/components/query-error";
import { Screen, SectionTitle } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { groupByDay } from "@/lib/activity-days";
import { authClient } from "@/lib/auth-client";
import type { ActivityItem } from "@/lib/domain-types";
import { Link } from "@/lib/navigation";
import { activityQuery } from "@/lib/queries";
import { ActivityRow } from "./activity-row";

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
