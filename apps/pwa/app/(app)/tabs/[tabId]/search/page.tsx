import { useEffect, useState } from "react";
import useInfiniteScroll from "react-infinite-scroll-hook";
import { SearchX } from "lucide-react";
import { ChipRow } from "@/components/choice";
import { EmptyState } from "@/components/empty-state";
import { FeedSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard, QueryErrorInline } from "@/components/query-error";
import { BackButton, Screen } from "@/components/screen";
import { Input } from "@/components/ui/input";
import { useParams } from "@/lib/navigation";
import { useTypingField } from "@/lib/open-keyboard";
import { cn } from "@/lib/utils";
import { TabFeed } from "../tab-feed";
import { useTab } from "../use-tab";
import { useTabFeed, type FeedFilter } from "../use-tab-feed";

const FILTERS: Array<{ value: FeedFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "involved", label: "I’m involved" },
  { value: "owed", label: "I’m owed" },
  { value: "owe", label: "I owe" },
  { value: "settlements", label: "Payments" },
];

export function TabSearchPage() {
  const { tabId = "" } = useParams<{ tabId: string }>();
  const view = useTab(tabId);
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [text, setText] = useState("");
  const inputRef = useTypingField();
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(text.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [text]);

  const feed = useTabFeed(tabId, view.userId, { filter, search });
  const [sentinelRef, { rootRef }] = useInfiniteScroll({
    loading: feed.loadingMore,
    hasNextPage: feed.hasMore,
    onLoadMore: feed.loadMore,
    disabled: feed.loadMoreFailed,
    rootMargin: "0px 0px 600px 0px",
  });

  return (
    <Screen
      bodyRef={rootRef}
      className="px-3.5 pb-6"
      header={
        <div className="shrink-0">
          <header className="flex min-h-[54px] items-center gap-1 pl-1.5 pr-4">
            <BackButton href={`/tabs/${tabId}`} />
            <Input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              autoCorrect="off"
              // A phone would show the field without its keyboard.
              autoFocus={window.matchMedia("(pointer: fine)").matches}
              aria-label="Search expenses and payments"
              placeholder={view.title ? `Search ${view.title}` : "Search"}
              className="h-[46px] rounded-full"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </header>
          <ChipRow label="Filter" value={filter} onChange={setFilter} options={FILTERS} />
        </div>
      }
    >
      <div
        className={cn(
          "flex flex-col gap-[7px] transition-opacity",
          feed.updating && "opacity-50",
        )}
      >
        {feed.missing ? (
          <QueryErrorCard title="We couldn’t search this tab" onRetry={feed.retry} />
        ) : feed.loading || !view.tab ? (
          <FeedSkeleton />
        ) : feed.entries.length === 0 ? (
          !feed.hasMore && (
            <EmptyState icon={SearchX} title={search ? "No matches" : "Nothing here"}>
              Try another word or filter.
            </EmptyState>
          )
        ) : (
          <TabFeed entries={feed.entries} view={view} />
        )}
        {feed.loadingMore && <FeedSkeleton count={2} />}
        {(feed.loadMoreFailed || feed.stale) && (
          <QueryErrorInline
            message={feed.loadMoreFailed ? "Couldn’t load more" : "Couldn’t refresh"}
            onRetry={feed.loadMoreFailed ? feed.loadMore : feed.retry}
            retrying={feed.retrying}
          />
        )}
        {feed.hasMore && <div ref={sentinelRef} className="h-px" />}
      </div>
    </Screen>
  );
}
