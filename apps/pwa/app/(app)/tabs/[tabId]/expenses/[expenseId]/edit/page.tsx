import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FormSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { Card } from "@/components/rows";
import {
  BackButton,
  Screen,
  ScreenFooter,
  ScreenHeader,
  SCREEN_PADDING,
} from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import type { Expense } from "@/lib/domain-types";
import {
  buildExpenseUpdateBody,
  resolveExpensePayerParticipantId,
  splitOfExpense,
} from "@/lib/expense-form";
import { toEntryDate } from "@/lib/format-date";
import { useGoBack, useParams } from "@/lib/navigation";
import { currencyDecimals } from "@/lib/number-pad";
import { expenseQuery } from "@/lib/queries";
import { useHoldUpdates } from "@/lib/update-guard";
import { useOnlineStatus } from "@/lib/use-online-status";
import {
  AmountInput,
  AmountNote,
  CurrencyButton,
  DetailRows,
  ExpenseSheets,
  FacePicker,
} from "../../../expense-fields";
import { useExpenseEditor } from "../../../use-expense-editor";
import { useTab, type TabView } from "../../../use-tab";

export function EditExpensePage() {
  const { tabId = "", expenseId = "" } = useParams<{ tabId: string; expenseId: string }>();
  const view = useTab(tabId);
  const result = useQuery(expenseQuery(tabId, expenseId));
  const expense = result.data;
  const backHref = `/tabs/${tabId}/expenses/${expenseId}`;

  if (view.tab && expense && !expense.deletedAt) {
    return <EditExpense key={expense.id} view={view} expense={expense} backHref={backHref} />;
  }
  const { query } = view;
  const failed =
    query.isError || result.isError || (query.isSuccess && !view.tab) || (result.isSuccess && !expense);
  return (
    <Screen
      header={<ScreenHeader left={<BackButton href={backHref} close />} title="Edit expense" />}
    >
      {expense?.deletedAt ? (
        <EmptyState icon={Trash2} title="This expense is deleted">
          Restore it first, then you can change it.
        </EmptyState>
      ) : failed ? (
        <QueryErrorCard
          title="We couldn’t load this expense"
          onRetry={() => {
            void query.refetch();
            void result.refetch();
          }}
        />
      ) : (
        <FormSkeleton />
      )}
    </Screen>
  );
}

function EditExpense({
  view,
  expense,
  backHref,
}: {
  view: TabView;
  expense: Expense;
  backHref: string;
}) {
  const goBack = useGoBack();
  const online = useOnlineStatus();
  const stored = useMemo(() => splitOfExpense(expense), [expense]);
  const editor = useExpenseEditor({
    view,
    initial: {
      amount: expense.originalAmount.toFixed(currencyDecimals(expense.currency)),
      currency: expense.currency,
      description: expense.description,
      date: toEntryDate(expense.expenseDate),
      participantIds: expense.splits.flatMap((s) => s.participantId ?? s.userId ?? []),
      payerId: resolveExpensePayerParticipantId(
        expense,
        view.people.map((p) => ({ id: p.participantId, userId: p.userId })),
      ),
      split: stored.entered,
      repeat: null,
    },
    originalSplit:
      stored.entered && stored.stored
        ? { split: stored.entered, stored: stored.stored, tabTotal: expense.amount }
        : undefined,
    onSave: async ({ values, payerId, split }) => {
      const saved = await api.expenses.update(
        expense.tabId,
        expense.id,
        buildExpenseUpdateBody(values, payerId, split),
      );
      if (!saved.success) return saved.error ?? "Couldn’t save the changes.";
      toast.success("Changes saved");
      goBack(backHref);
      return null;
    },
  });
  const { edits, update, save, saving } = editor;
  useHoldUpdates(editor.changed);

  return (
    <>
      <Screen
        header={
          <ScreenHeader
            left={<BackButton href={backHref} close />}
            title="Edit expense"
            subtitle={view.friend ? `${view.friend.name} is told what changed` : "Everyone in the tab is told what changed"}
          />
        }
        className={SCREEN_PADDING}
        footer={
          <ScreenFooter>
            <AmountNote editor={editor} />
            <Button size="lg" disabled={saving || !online} onClick={() => void save()}>
              {saving ? "Saving…" : online ? "Save changes" : "You’re offline"}
            </Button>
          </ScreenFooter>
        }
      >
        <Card>
          <label className="block">
            <span className="mb-1.5 block text-[15px] font-semibold text-soft">For</span>
            <Input
              value={edits.description}
              maxLength={500}
              autoComplete="off"
              onChange={(e) => update({ description: e.target.value })}
            />
          </label>
          <div className="mt-3 text-[15px] font-semibold text-soft">Amount</div>
          <div className="mt-1.5 flex h-14 items-center rounded-2xl border border-field-border bg-field pl-4 pr-1.5 focus-within:border-link">
            <AmountInput editor={editor} className="flex-1 text-[28px]" />
            <CurrencyButton editor={editor} />
          </div>
        </Card>
        <Card className="py-2 [--under:var(--card)]">
          <DetailRows editor={editor} />
          <FacePicker editor={editor} className="border-t border-white/8" />
        </Card>
      </Screen>
      <ExpenseSheets editor={editor} />
    </>
  );
}
