import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { McpSourceBadge } from "@/components/mcp-source-badge";
import useInfiniteScroll from "react-infinite-scroll-hook";
import type { ActivityItem } from "@/lib/domain-types";
import { authClient } from "@/lib/auth-client";
import { Link } from "@/lib/navigation";
import { ReceiptText, Users } from "lucide-react";
import { getDisplayName } from "@/lib/display-name";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { ActivityListSkeleton } from "@/components/page-skeletons";
import { motion } from "framer-motion";
import { STAGGER_LIMIT, staggerContainer, staggerItem, useListEntrance } from "@/lib/animations";
import { AnimatedCard } from "@/components/motion/animated-card";
import { useMemo } from "react";
import {
  formatAmount,
  formatAmountWithCurrencyCode,
} from "@/lib/format-amount";
import { cn } from "@/lib/utils";
import { ExpenseYourBalance } from "@/components/expense-your-balance";
import { formatAppDate, formatRelativeCalendarDate } from "@/lib/format-date";
import { activityQuery, queryKeys } from "@/lib/queries";

export function ActivityPage() {
  const queryClient = useQueryClient();
  const listInitial = useListEntrance("activity");
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id ?? "";

  const {
    data,
    isPending,
    isFetching,
    isError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    ...activityQuery(),
    enabled: !!session?.user,
  });

  const items = useMemo((): ActivityItem[] => {
    const flat = (data?.pages ?? []).flatMap((p) =>
      p && typeof p === "object" && "items" in p
        ? (p.items as ActivityItem[])
        : [],
    );
    const seen = new Set<string>();
    return flat.filter((item) => {
      const k = `${item.type}:${item.id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [data]);

  const [infiniteRef] = useInfiniteScroll({
    loading: isFetchingNextPage,
    hasNextPage: hasNextPage ?? false,
    onLoadMore: fetchNextPage,
    rootMargin: "0px 0px 200px 0px",
  });

  const showSkeleton = isPending || (isFetching && items.length === 0);

  return (
    <div className="p-4">
      <div className="mx-auto max-w-2xl space-y-6">
        <section className="space-y-4">
          <h2 className="text-base font-medium mb-1">Activity</h2>
          <p className="text-xs text-muted-foreground mb-4">
            Recent expenses and settlements across your tabs
          </p>
          {isError ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-muted-foreground mb-4">Something went wrong</p>
              <Button
                variant="outline"
                onClick={() => {
                  queryClient.resetQueries({ queryKey: queryKeys.activity });
                }}
              >
                Retry
              </Button>
            </div>
          ) : showSkeleton ? (
            <ActivityListSkeleton />
          ) : !items || items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
              No activity yet
            </p>
          ) : (
            <motion.div
              className="flex flex-col gap-3"
              variants={staggerContainer}
              initial={listInitial}
              animate="animate"
            >
              {items.map((item, i) => {
                const shouldAnimate = i < STAGGER_LIMIT;
                if (item.type === "expense") {
                  const payerAvatarSeed =
                    item.paidById ??
                    item.paidByParticipantId ??
                    item.paidByEmail;
                  return (
                    <motion.div
                      key={`exp-${item.id}`}
                      variants={shouldAnimate ? staggerItem : undefined}
                    >
                      <Link to={`/tabs/${item.tabId}/expenses/${item.id}`}>
                        <AnimatedCard
                          className={`flex flex-col gap-2 rounded-xl border border-border bg-card/50 p-4 hover:bg-muted/50 hover:border-border/80 ${
                            item.deletedAt ? "opacity-60" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <UserAvatar userId={payerAvatarSeed} size="sm" />
                              <span
                                className={`font-medium truncate min-w-0 ${
                                  item.deletedAt ? "text-muted-foreground" : ""
                                }`}
                              >
                                {item.description}
                              </span>
                              {item.deletedAt && (
                                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  Deleted
                                </span>
                              )}
                            </div>
                            <span
                              className={cn(
                                "text-sm font-medium shrink-0 tabular-nums",
                                item.deletedAt && "text-muted-foreground",
                              )}
                            >
                              {formatAmount(item.amount, item.tabCurrency)}
                            </span>
                          </div>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                              {getDisplayName(
                                {
                                  id: item.paidById ?? undefined,
                                  username: item.paidByUsername,
                                  name: item.paidByName,
                                  email: item.paidByEmail,
                                },
                                currentUserId,
                              )}{" "}
                              paid{" "}
                              {item.tabIsDirect && item.directOtherUser ? (
                                item.paidById === currentUserId &&
                                (item.yourShare == null ||
                                  item.yourShare <= 0.001) ? (
                                  <>
                                    —{" "}
                                    <span className="text-foreground">
                                      {getDisplayName(
                                        item.directOtherUser,
                                        currentUserId,
                                      )}
                                    </span>{" "}
                                    owes you{" "}
                                    <span className="text-foreground font-medium">
                                      {formatAmount(
                                        item.amount - (item.yourShare ?? 0),
                                        item.tabCurrency,
                                      )}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    — You split with{" "}
                                    <span className="text-foreground">
                                      {getDisplayName(
                                        item.directOtherUser,
                                        currentUserId,
                                      )}
                                    </span>
                                  </>
                                )
                              ) : (
                                <>
                                  in{" "}
                                  <span className="inline-flex items-center gap-1 text-foreground">
                                    <ReceiptText className="h-3.5 w-3.5 shrink-0 text-tab-icon" />
                                    {item.tabName}
                                  </span>
                                </>
                              )}
                            </p>
                            {item.expenseCurrency !== item.tabCurrency ? (
                              <span className="text-sm font-normal text-muted-foreground tabular-nums shrink-0 text-right pt-0.5">
                                {formatAmountWithCurrencyCode(
                                  item.originalAmount,
                                  item.expenseCurrency,
                                )}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-end justify-between gap-3 pt-0.5">
                            <p className="text-xs text-muted-foreground min-w-0 flex items-center gap-1.5">
                              {formatRelativeCalendarDate(item.expenseDate)}
                              <McpSourceBadge client={item.viaMcpClient} />
                            </p>
                            <ExpenseYourBalance
                              expenseAmount={item.amount}
                              tabCurrency={item.tabCurrency}
                              paidById={item.paidById}
                              paidByParticipantId={item.paidByParticipantId}
                              currentUserId={currentUserId}
                              yourShare={item.yourShare}
                              deleted={!!item.deletedAt}
                            />
                          </div>
                        </AnimatedCard>
                      </Link>
                    </motion.div>
                  );
                }
                if (item.type === "placeholder_merge") {
                  return (
                    <motion.div
                      key={`merge-${item.id}`}
                      variants={shouldAnimate ? staggerItem : undefined}
                    >
                      <Link to={`/tabs/${item.tabId}`}>
                        <AnimatedCard className="flex flex-col gap-2 rounded-xl border border-border bg-card/50 p-4 hover:bg-muted/50 hover:border-border/80">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <Users className="h-5 w-5 shrink-0 text-muted-foreground" />
                              <span className="font-medium truncate min-w-0">
                                Placeholder merged
                              </span>
                            </div>
                          </div>
                          <p className="text-sm text-muted-foreground min-w-0">
                            {getDisplayName(
                              {
                                id: item.performedByUserId,
                                username: item.performedByUsername,
                                name: item.performedByName,
                                email: item.performedByEmail,
                              },
                              currentUserId,
                            )}{" "}
                            merged{" "}
                            <span className="text-foreground font-medium">
                              &quot;{item.placeholderDisplayName}&quot;
                            </span>{" "}
                            (placeholder) with{" "}
                            <span className="text-foreground font-medium">
                              {item.targetDisplayName}
                            </span>
                            {item.tabIsDirect && item.directOtherUser ? (
                              <>
                                {" "}
                                — You split with{" "}
                                <span className="text-foreground">
                                  {getDisplayName(
                                    item.directOtherUser,
                                    currentUserId,
                                  )}
                                </span>
                              </>
                            ) : (
                              <>
                                {" "}
                                in{" "}
                                <span className="inline-flex items-center gap-1 text-foreground">
                                  <ReceiptText className="h-3.5 w-3.5 shrink-0 text-tab-icon" />
                                  {item.tabName}
                                </span>
                              </>
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatAppDate(item.createdAt)}
                          </p>
                        </AnimatedCard>
                      </Link>
                    </motion.div>
                  );
                }
                const settlementFromAvatar =
                  item.fromUserId ?? item.fromUserEmail;
                return (
                  <motion.div
                    key={`set-${item.id}`}
                    variants={shouldAnimate ? staggerItem : undefined}
                  >
                    <Link to={`/tabs/${item.tabId}/settlements/${item.id}`}>
                      <AnimatedCard className="flex flex-col gap-2 rounded-xl border border-border bg-card/50 p-4 hover:bg-muted/50 hover:border-border/80">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <UserAvatar userId={settlementFromAvatar} size="sm" />
                            <span className="font-medium truncate">
                              {getDisplayName(
                                {
                                  id: item.fromUserId ?? undefined,
                                  username: item.fromUserUsername,
                                  name: item.fromUserName,
                                  email: item.fromUserEmail,
                                },
                                currentUserId,
                              )}{" "}
                              paid{" "}
                              {getDisplayName(
                                {
                                  id: item.toUserId ?? undefined,
                                  username: item.toUserUsername,
                                  name: item.toUserName,
                                  email: item.toUserEmail,
                                },
                                currentUserId,
                              )}
                            </span>
                          </div>
                          <span className="text-sm font-medium shrink-0">
                            {formatAmount(item.amount, item.tabCurrency)}
                          </span>
                        </div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm text-muted-foreground flex items-center gap-1.5 flex-wrap min-w-0">
                            Settlement{" "}
                            {item.tabIsDirect && item.directOtherUser ? (
                              <>
                                — You split with{" "}
                                <span className="text-foreground">
                                  {getDisplayName(
                                    item.directOtherUser,
                                    currentUserId,
                                  )}
                                </span>
                              </>
                            ) : (
                              <>
                                in{" "}
                                <span className="inline-flex items-center gap-1 text-foreground">
                                  <ReceiptText className="h-3.5 w-3.5 shrink-0 text-tab-icon" />
                                  {item.tabName}
                                </span>
                              </>
                            )}
                          </p>
                          {item.settlementCurrency &&
                          item.settlementCurrency !== item.tabCurrency &&
                          item.originalAmount != null ? (
                            <span className="text-sm font-normal text-muted-foreground tabular-nums shrink-0 text-right pt-0.5">
                              {formatAmountWithCurrencyCode(
                                item.originalAmount,
                                item.settlementCurrency,
                              )}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                          {formatRelativeCalendarDate(item.settlementDate)}
                          <McpSourceBadge client={item.viaMcpClient} />
                        </p>
                      </AnimatedCard>
                    </Link>
                  </motion.div>
                );
              })}
              {isFetchingNextPage && <ActivityListSkeleton count={2} />}
              {hasNextPage && <div ref={infiniteRef} className="h-1" />}
            </motion.div>
          )}
        </section>
      </div>
    </div>
  );
}
