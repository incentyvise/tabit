import { useState, useMemo, useEffect } from "react";
import { Link, useParams, useSearchParams } from "@/lib/navigation";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { authClient } from "@/lib/auth-client";
import { AddExpenseForm } from "../tabs/[tabId]/add-expense-form";
import { Button } from "@/components/ui/button";
import { getDisplayName } from "@/lib/display-name";
import { ArrowLeft, Search } from "lucide-react";
import { TabListSkeleton, FormPageSkeleton } from "@/components/page-skeletons";
import { Input } from "@/components/ui/input";
import { TabListItem, type TabListItemData } from "@/components/tab-list-item";
import { AnimatedCard } from "@/components/motion/animated-card";
import { StaggerItem } from "@/components/motion/stagger-item";
import { StaggerList } from "@/components/motion/stagger-list";
import { QueryErrorCard, QueryErrorInline } from "@/components/query-error";
import { friendsQuery, tabQuery, tabsQuery } from "@/lib/queries";
import type { CreatedExpense } from "@/lib/expense-added";

type LogExpenseManualProps = {
  onSuccess: (created: CreatedExpense) => void;
};

export function LogExpenseManual({ onSuccess }: LogExpenseManualProps) {
  const params = useParams<{ tabId?: string }>();
  const [searchParams] = useSearchParams();
  const tabIdFromParams = params?.tabId ?? searchParams.get("tabId");
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id ?? "";

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTabId, setSelectedTabId] = useState<string | null>(
    () => tabIdFromParams ?? null,
  );
  const [pickedAnotherTab, setPickedAnotherTab] = useState(false);

  useEffect(() => {
    if (tabIdFromParams) {
      setSelectedTabId(tabIdFromParams);
      setPickedAnotherTab(false);
    } else {
      setSelectedTabId(null);
    }
  }, [tabIdFromParams]);

  const {
    data: friends,
    isLoading: friendsLoading,
    isError: friendsError,
    refetch: refetchFriends,
  } = useQuery(friendsQuery());

  const {
    data: tabs,
    isLoading: tabsLoading,
    isError: tabsError,
    refetch: refetchTabs,
  } = useQuery(tabsQuery());
  const friendsFailed = friendsError && !friends;
  const tabsFailed = tabsError && !tabs;
  const retryFailed = () => {
    if (friendsFailed) void refetchFriends();
    if (tabsFailed) void refetchTabs();
  };

  const effectiveTabId =
    selectedTabId ??
    (tabIdFromParams && !pickedAnotherTab ? tabIdFromParams : null);

  const allTabs = useMemo((): TabListItemData[] => {
    const items: TabListItemData[] = [];
    tabs?.forEach((t) => {
      items.push({
        type: "group",
        id: t.id,
        name: t.name,
        balance: t.balance ?? 0,
        currency: t.currency,
        expenseCount: t.expenseCount ?? 0,
        lastExpenseDate: t.lastExpenseDate,
        memberUserIds: t.memberUserIds,
      });
    });
    friends?.forEach((f) => {
      items.push({
        type: "direct",
        id: f.id,
        displayName: getDisplayName(f.friend, undefined, { useFullName: true }),
        username: f.friend.username,
        balance: f.balance,
        currency: f.currency,
        expenseCount: f.expenseCount,
        lastExpenseDate: f.lastExpenseDate,
        friendId: f.friend.id,
      });
    });
    const lastExpenseMs = (d: string | Date | null | undefined) => {
      if (d == null) return 0;
      const t = typeof d === "string" ? Date.parse(d) : d.getTime();
      return Number.isFinite(t) ? t : 0;
    };
    items.sort((a, b) => {
      const countA = a.expenseCount ?? 0;
      const countB = b.expenseCount ?? 0;
      if (countB !== countA) return countB - countA;
      return (
        lastExpenseMs(b.lastExpenseDate) - lastExpenseMs(a.lastExpenseDate)
      );
    });
    return items;
  }, [tabs, friends]);

  const filteredTabs = useMemo(() => {
    if (!searchQuery.trim()) return allTabs;
    const q = searchQuery.trim().toLowerCase().replace(/^@/, "");
    return allTabs.filter((item) => {
      const name = item.type === "group" ? item.name : item.displayName;
      if (name.toLowerCase().includes(q)) return true;
      if (item.type === "direct" && item.username?.toLowerCase().includes(q)) {
        return true;
      }
      return false;
    });
  }, [allTabs, searchQuery]);

  const { data: tab, isLoading: tabLoading } = useQuery(
    tabQuery(effectiveTabId ?? ""),
  );

  const isLoading = tabsLoading || friendsLoading;
  const hasAnyTabs = (tabs?.length ?? 0) > 0 || (friends?.length ?? 0) > 0;

  return (
    <div className="h-full">
      {/* One presence for both branches so picker <-> form actually cross-fades
          (separate presences in a ternary unmount without exit animations). */}
      <AnimatePresence mode="wait">
        {!effectiveTabId ? (
          isLoading ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="py-2"
            >
              <TabListSkeleton count={5} />
            </motion.div>
          ) : !hasAnyTabs && (friendsFailed || tabsFailed) ? (
            <motion.div
              key="error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="py-4"
            >
              <QueryErrorCard onRetry={retryFailed} />
            </motion.div>
          ) : !hasAnyTabs ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="space-y-4 py-4"
            >
              <p className="text-sm text-muted-foreground">
                No tabs yet. Create a tab or add a friend first.
              </p>
              <div className="flex flex-col gap-2">
                <Button asChild variant="outline" className="w-full">
                  <Link to="/tabs/new">Create tab</Link>
                </Button>
                <Button asChild variant="outline" className="w-full">
                  <Link to="/friends/addFriend">Add friend</Link>
                </Button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="list"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="space-y-3"
            >
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder="Search tabs..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              {(friendsFailed || tabsFailed) && (
                <QueryErrorInline
                  message={
                    friendsFailed
                      ? "Couldn't load your friends"
                      : "Couldn't load your group tabs"
                  }
                  onRetry={retryFailed}
                />
              )}
              <div className="flex flex-col gap-3 overflow-y-auto">
                {filteredTabs.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    No tabs match your search
                  </p>
                ) : (
                  <StaggerList
                    listId="log-expense-tabs"
                    className="flex w-full flex-col gap-3"
                  >
                    {filteredTabs.map((item, i) => (
                      <StaggerItem
                        key={item.id}
                        index={i}
                        className="w-full"
                      >
                        <AnimatedCard className="w-full">
                          <TabListItem
                            item={item}
                            currentUserId={currentUserId}
                            onClick={() => setSelectedTabId(item.id)}
                          />
                        </AnimatedCard>
                      </StaggerItem>
                    ))}
                  </StaggerList>
                )}
              </div>
            </motion.div>
          )
        ) : tabLoading ? (
          <motion.div
            key="tab-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <FormPageSkeleton />
          </motion.div>
        ) : !tab ? (
          <motion.p
            key="tab-not-found"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="text-sm text-muted-foreground"
          >
            Tab not found
          </motion.p>
        ) : (
          (() => {
            const ledgerCount =
              tab.participants && tab.participants.length > 0
                ? tab.participants.length
                : tab.members.length;
            const needsMorePeople = !tab.isDirect && ledgerCount < 2;

            if (needsMorePeople) {
              return (
                <motion.div
                  key="tab-invite"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-4 py-2"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="-ml-2"
                    onClick={() => {
                      setPickedAnotherTab(true);
                      setSelectedTabId(null);
                    }}
                  >
                    <ArrowLeft /> Pick another tab
                  </Button>
                  <p className="text-sm text-muted-foreground">
                    Add another member or a placeholder so you can split
                    expenses.
                  </p>
                  <Button asChild variant="outline" className="w-full">
                    <Link to={`/tabs/${effectiveTabId}/members`}>
                      Members and placeholders
                    </Link>
                  </Button>
                </motion.div>
              );
            }

            return (
              <motion.div
                key={`tab-form-${effectiveTabId}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="space-y-2"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-ml-2"
                  onClick={() => {
                    setPickedAnotherTab(true);
                    setSelectedTabId(null);
                  }}
                >
                  <ArrowLeft /> Pick another tab
                </Button>
                <AddExpenseForm
                  tabId={effectiveTabId}
                  tabCurrency={tab.currency ?? "USD"}
                  members={tab.members}
                  participants={tab.participants ?? []}
                  currentUserId={currentUserId}
                  onSuccess={onSuccess}
                />
              </motion.div>
            );
          })()
        )}
      </AnimatePresence>
    </div>
  );
}
