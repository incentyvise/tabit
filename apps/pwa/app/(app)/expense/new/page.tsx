import { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { AddExpenseForm, type ExpenseStart } from "@/app/(app)/tabs/[tabId]/add-expense-form";
import type { AddedExpense } from "@/app/(app)/tabs/[tabId]/create-expense";
import type { ExpenseEdits } from "@/app/(app)/tabs/[tabId]/use-expense-editor";
import { useTab } from "@/app/(app)/tabs/[tabId]/use-tab";
import { Segmented } from "@/components/choice";
import { EmptyState } from "@/components/empty-state";
import { FaceGroup } from "@/components/face";
import { FormSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { BackButton, Screen, SCREEN_PADDING, ScreenHeader } from "@/components/screen";
import { useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import {
  ADD_EXPENSE_FROM,
  afterSaveHref,
  cancelFallbackHref,
  landsWhereStarted,
} from "@/lib/expense-added";
import { lastExpenseMode, rememberExpenseMode, type ExpenseMode } from "@/lib/expense-mode";
import type { SavedExpenseForm } from "@/lib/expense-form";
import { keepDraft, readDraft } from "@/lib/form-drafts";
import {
  Link,
  useGoBack,
  useLocation,
  useNavigate,
  useReplacePrevious,
  useSearchParams,
} from "@/lib/navigation";
import { cancelKeyboard, openKeyboard } from "@/lib/open-keyboard";
import { friendsQuery, preferencesQuery, tabsQuery } from "@/lib/queries";
import { AddedScreen } from "./added-screen";
import { TabPickerList, TabPickerSheet } from "./tab-picker";
import { WriteExpense } from "./write-expense";

/** `?tabId=` picks the tab, `?mode=write|form` how to start. */
export function LogExpensePage() {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id;
  // Kept drafts belong to a user; wait to know which.
  if (!userId) return null;
  return <AddExpense userId={userId} />;
}

function AddExpense({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const goBack = useGoBack();
  const replacePrevious = useReplacePrevious();
  const cameFrom = (useLocation().state as unknown as Record<string, unknown> | undefined)?.[
    ADD_EXPENSE_FROM
  ] as string | undefined;
  const [searchParams] = useSearchParams();
  const presetTabId = searchParams.get("tabId");
  const closeHref = cancelFallbackHref(presetTabId);
  const { data: preferences } = useQuery(preferencesQuery());
  const { data: tabs } = useQuery(tabsQuery());
  const { data: friends } = useQuery(friendsQuery());

  const formKey = `expense:${userId}`;
  const textKey = `ai-text:${userId}`;
  const [tabId, setTabId] = useState(
    () => presetTabId ?? readDraft<SavedExpenseForm>(formKey)?.tabId ?? null,
  );
  const only = tabs && friends && tabs.length + friends.length === 1;
  const activeTabId = tabId ?? (only ? (tabs[0] ?? friends[0])!.id : null);
  const view = useTab(activeTabId ?? "");

  const [chosenMode, setChosenMode] = useState<ExpenseMode | null>(() => {
    const wanted = searchParams.get("mode");
    return wanted === "write" || wanted === "form" ? wanted : lastExpenseMode();
  });
  // Names in a text are matched to people you split with; there are none yet.
  const splitsWithNobody =
    !!tabs &&
    friends?.length === 0 &&
    !tabs.some((t) => t.memberUserIds?.some((id) => id !== userId));
  const preferred = preferences?.addExpensePreference;
  const mode: ExpenseMode =
    chosenMode ??
    (preferred ? (preferred === "manual" ? "form" : "write") : splitsWithNobody ? "form" : "write");

  // The button that led here couldn't know yet.
  const nothingToType = mode === "form" || (tabs?.length === 0 && friends?.length === 0);
  useLayoutEffect(() => {
    if (nothingToType) cancelKeyboard();
  }, [nothingToType]);

  const picker = useSheet("tab");
  const [added, setAdded] = useState<AddedExpense[] | null>(null);
  /** Remounts the forms for the next expense, empty. */
  const [round, setRound] = useState(0);
  const typed = useRef<ExpenseEdits | null>(null);
  const written = useRef<string | null>(null);
  const [start, setStart] = useState<ExpenseStart | undefined>();

  /** Whatever was typed is still there after moving to a tab or mode and back. */
  function carryOver() {
    const t = typed.current;
    if (!t) return;
    setStart({
      amount: t.amount,
      description: t.description,
      date: t.date,
      currency: t.currency === view.currency ? undefined : t.currency,
    });
    setRound((r) => r + 1);
  }

  /** Once something is typed, preferences that load later don't switch it. */
  function stayInMode() {
    setChosenMode((chosen) => chosen ?? mode);
  }

  function changeMode(next: ExpenseMode) {
    if (next === mode) return;
    if (mode === "form") carryOver();
    setChosenMode(next);
    const stored = next === "write" ? "ai" : "manual";
    rememberExpenseMode(stored);
    void api.preferences.update({ addExpensePreference: stored });
  }

  function changeTab(id: string) {
    // People and split belong to the old tab, the rest moves along.
    if (mode === "form" && id !== activeTabId) carryOver();
    setTabId(id);
  }

  function newTab() {
    keepDraft(mode === "form" ? formKey : textKey);
    openKeyboard();
    void navigate("/tabs/new");
  }

  /** Shows the new expenses in their tab, replacing this page in the history. */
  function finish(saved: AddedExpense[]) {
    const href = afterSaveHref(saved);
    if (!href) {
      goBack(closeHref);
      return;
    }
    // Back on that page, so history holds it once.
    if (landsWhereStarted(href, cameFrom)) replacePrevious(href);
    else void navigate(href, { replace: true });
  }

  if (added) {
    return (
      <AddedScreen
        added={added}
        onDone={() => finish(added)}
        onEdit={(e) =>
          void navigate(`/tabs/${e.tabId}/expenses/${e.expenseId}/edit`, { replace: true })
        }
        onAddAnother={() => {
          setAdded(null);
          setStart(undefined);
          typed.current = null;
          written.current = "";
          setRound((r) => r + 1);
        }}
      />
    );
  }

  const header = (
    <ScreenHeader left={<BackButton href={closeHref} close />}>
      <Segmented<ExpenseMode>
        label="How to add it"
        className="min-w-0 flex-1"
        value={mode}
        onChange={changeMode}
        options={[
          { value: "write", label: "Write" },
          { value: "form", label: "Form" },
        ]}
      />
      <span className="w-[46px] shrink-0" />
    </ScreenHeader>
  );

  if (tabs?.length === 0 && friends?.length === 0) {
    return (
      <Screen header={header}>
        <EmptyState
          icon={Users}
          title="Who are you sharing with?"
          action={
            <>
              <Button asChild size="lg">
                <Link to="/tabs/new">Start a group</Link>
              </Button>
              <Button asChild size="lg" variant="quiet">
                <Link to="/friends/addFriend">Add a friend</Link>
              </Button>
            </>
          }
        >
          Add someone first. Then you can write things like “50 dinner with Sam”.
        </EmptyState>
      </Screen>
    );
  }

  const tabRow = (
    <button
      type="button"
      onClick={picker.show}
      className="mt-1 flex min-h-[58px] w-full short:mt-0 short:min-h-[50px] short:py-1 items-center gap-3 rounded-[20px] bg-card py-1.5 pl-3.5 pr-3 text-left focus-visible:outline-2 focus-visible:outline-link"
    >
      {view.tab && (
        <FaceGroup
          people={(view.others.length > 0 ? view.others : view.current).map((p) => p.person)}
          size={36}
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-muted-foreground">
          {view.friend ? "With" : "In"}
        </span>
        <span className="block truncate font-semibold leading-snug">
          {view.tab ? view.title : activeTabId ? "…" : "The tab you mention"}
        </span>
      </span>
      <span className="font-semibold text-link">{activeTabId ? "Change" : "Choose"}</span>
    </button>
  );
  const pickerSheet = (
    <TabPickerSheet sheet={picker} value={activeTabId} onPick={changeTab} onNew={newTab} />
  );

  if (mode === "write") {
    return (
      <>
        <WriteExpense
          header={header}
          tabRow={tabRow}
          tabId={activeTabId}
          draftKey={textKey}
          initialText={written.current}
          onText={(text) => {
            written.current = text;
            if (text) stayInMode();
          }}
          onDone={(saved) => (saved.length > 0 ? setAdded(saved) : goBack(closeHref))}
        />
        {pickerSheet}
      </>
    );
  }

  if (!activeTabId) {
    return (
      <Screen header={header} className={SCREEN_PADDING}>
        <h1 className="px-1 pb-3 pt-4 font-display text-[26px] font-semibold">
          Where does it go?
        </h1>
        <TabPickerList value={null} onPick={changeTab} onNew={newTab} />
      </Screen>
    );
  }

  if (!view.tab) {
    return (
      <Screen header={header}>
        {view.query.isPending ? (
          <FormSkeleton />
        ) : view.query.isError ? (
          <QueryErrorCard
            title="We couldn’t load this tab"
            onRetry={() => void view.query.refetch()}
          />
        ) : (
          <EmptyState
            icon={Users}
            title="We can’t find this tab"
            action={
              <Button size="lg" onClick={() => setTabId(null)}>
                Choose another
              </Button>
            }
          />
        )}
      </Screen>
    );
  }

  if (view.current.length < 2) {
    return (
      <>
        <Screen header={header} className={SCREEN_PADDING}>
          {tabRow}
          <EmptyState
            icon={Users}
            title="It’s just you here"
            action={
              <>
                <Button asChild size="lg">
                  <Link to={`/tabs/${activeTabId}/invite`}>Invite people</Link>
                </Button>
                <Button asChild size="lg" variant="quiet">
                  <Link to={`/tabs/${activeTabId}/members?add=1`}>Add by name</Link>
                </Button>
              </>
            }
          >
            Add someone, with or without an account, to split with.
          </EmptyState>
        </Screen>
        {pickerSheet}
      </>
    );
  }

  return (
    <>
      <AddExpenseForm
        key={`${activeTabId}:${round}`}
        view={view}
        header={header}
        tabRow={tabRow}
        start={start}
        draftKey={formKey}
        restoreDraft={round === 0}
        onEdit={(edits) => {
          typed.current = edits;
          if (edits.amount || edits.description) stayInMode();
        }}
        onAdded={(one) => setAdded([one])}
      />
      {pickerSheet}
    </>
  );
}
