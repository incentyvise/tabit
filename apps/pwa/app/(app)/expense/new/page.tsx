import { useEffect, useState } from "react";
import {
  Link,
  useGoBack,
  useLocation,
  useNavigate,
  useRouter,
  useSearchParams,
} from "@/lib/navigation";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { useNavTitle } from "@/app/(app)/context/nav-title-context";
import { LogExpenseAI } from "@/app/(app)/components/log-expense-ai";
import { LogExpenseManual } from "@/app/(app)/components/log-expense-manual";
import { api } from "@/lib/api-client";
import { ReceiptText, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { friendsQuery, preferencesQuery, tabsQuery } from "@/lib/queries";
import { toast } from "sonner";
import {
  ADD_EXPENSE_FROM,
  afterSaveHref,
  cancelFallbackHref,
  landsWhereStarted,
  showExpenseAddedToast,
  type CreatedExpense,
} from "@/lib/expense-added";

const ADD_EXPENSE_PREFERENCE_KEY = "add_expense_preference";

function getStoredPreference(): "ai" | "manual" | null {
  try {
    const ls = localStorage.getItem(ADD_EXPENSE_PREFERENCE_KEY);
    if (ls === "ai" || ls === "manual") return ls;
  } catch {
    /* ignore */
  }
  return null;
}

function setStoredPreference(value: "ai" | "manual") {
  try {
    localStorage.setItem(ADD_EXPENSE_PREFERENCE_KEY, value);
  } catch {
    /* ignore */
  }
}

export function LogExpensePage() {
  const setNavTitle = useNavTitle();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const router = useRouter();
  const cameFrom = (useLocation().state as unknown as Record<string, unknown> | undefined)?.[
    ADD_EXPENSE_FROM
  ] as string | undefined;
  const [searchParams] = useSearchParams();
  const presetTabId = searchParams.get("tabId");
  const cancelHref = cancelFallbackHref(presetTabId);

  const { data: preferences } = useQuery(preferencesQuery());

  const { data: session } = authClient.useSession();
  const { data: tabs } = useQuery(tabsQuery());
  const { data: friends } = useQuery(friendsQuery());
  const userId = session?.user?.id;

  // AI matches names to people you already split with, so it can't help yet.
  const splitsWithNobody =
    tabs?.length !== undefined &&
    friends?.length === 0 &&
    !tabs.some((t) => t.memberUserIds?.some((id) => id !== userId));
  const hasNoTabs = tabs?.length === 0 && friends?.length === 0;

  const [chosenMode, setChosenMode] = useState(getStoredPreference);
  const entryMode =
    chosenMode ??
    preferences?.addExpensePreference ??
    (splitsWithNobody ? "manual" : "ai");

  useEffect(() => {
    setNavTitle?.({ title: "Log Expense", backHref: cancelHref });
  }, [setNavTitle, cancelHref]);

  const handleEntryModeChange = (mode: "ai" | "manual") => {
    setChosenMode(mode);
    setStoredPreference(mode);
    void api.preferences.update({ addExpensePreference: mode });
  };

  const handleCancel = () => goBack(cancelHref);

  /** Show what was added, replacing this page so Back doesn't return to the form. */
  const handleSaved = (saved: CreatedExpense[]) => {
    const href = afterSaveHref(saved);
    // Every draft skipped: nothing to show.
    if (!href) {
      handleCancel();
      return;
    }
    if (landsWhereStarted(href, cameFrom) && router.history.canGoBack()) {
      // Step back to that page, then add ?added to it, so history holds it once.
      const unsubscribe = router.history.subscribe(() => {
        unsubscribe();
        void navigate(href, { replace: true });
      });
      router.history.back();
    } else {
      void navigate(href, { replace: true });
    }
    if (saved.length === 1) showExpenseAddedToast(saved[0]!, navigate);
    else toast.success(`${saved.length} expenses added`);
  };

  return (
    <div className="flex flex-col gap-2 p-4 min-h-full">
      <div className="flex w-full justify-center">
        <div
          role="tablist"
          className="inline-flex rounded-full border border-border bg-muted/50 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === "ai"}
            onClick={() => handleEntryModeChange("ai")}
            className={cn(
              "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all",
              entryMode === "ai"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Sparkles className="h-4 w-4" />
            AI
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === "manual"}
            onClick={() => handleEntryModeChange("manual")}
            className={cn(
              "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all",
              entryMode === "manual"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ReceiptText className="h-4 w-4" />
            Manual
          </button>
        </div>
      </div>

      {entryMode === "ai" && hasNoTabs ? (
        <div className="rounded-lg border border-dashed border-border px-6 py-8 text-center">
          <p className="font-medium">Add someone to split with first</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Then you can type or say things like "50 dinner with Sam", and check
            the details before saving.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button asChild size="lg">
              <Link to="/tabs/new">Create a tab</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/friends/addFriend">Add a friend</Link>
            </Button>
          </div>
        </div>
      ) : entryMode === "ai" ? (
        <LogExpenseAI
          onSuccess={handleSaved}
          onCancel={handleCancel}
          showCancelButton
        />
      ) : (
        <LogExpenseManual onSuccess={(created) => handleSaved([created])} />
      )}
    </div>
  );
}
