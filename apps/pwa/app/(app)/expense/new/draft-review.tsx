import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, CircleAlert, Loader2 } from "lucide-react";
import { AI_TEXT_MAX, type ExpenseDraft } from "models";
import { FormSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { Card } from "@/components/rows";
import { IconButton, Screen, ScreenHeader } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createExpense, type AddedExpense } from "@/app/(app)/tabs/[tabId]/create-expense";
import {
  AmountInput,
  AmountNote,
  CurrencyButton,
  DetailRows,
  ExpenseSheets,
  FacePicker,
} from "@/app/(app)/tabs/[tabId]/expense-fields";
import {
  useExpenseEditor,
  type ExpenseEdits,
} from "@/app/(app)/tabs/[tabId]/use-expense-editor";
import { useTab, type TabView } from "@/app/(app)/tabs/[tabId]/use-tab";
import { draftFormDefaults } from "@/lib/expense-form";
import { useHoldUpdates } from "@/lib/update-guard";
import { useOnlineStatus } from "@/lib/use-online-status";
import { describeDraft } from "./describe-draft";

export type CardStart = {
  /** Changed by hand before, when coming back to the same card. */
  edits?: ExpenseEdits;
  /** Set on the card a correction replaced; the text can't carry it. */
  repeat?: ExpenseEdits["repeat"];
};

/** One expense as it was understood. Nothing is saved until the user adds it. */
export function DraftReview({
  draft,
  start,
  onEdit,
  index,
  count,
  correcting,
  correctionError,
  onBack,
  onSkip,
  onCorrect,
  onAdded,
}: {
  draft: ExpenseDraft;
  start: CardStart;
  onEdit: (edits: ExpenseEdits) => void;
  index: number;
  count: number;
  correcting: boolean;
  correctionError: string | null;
  /** Missing once some are saved: reading the text again would add those twice. */
  onBack?: () => void;
  onSkip: () => void;
  /** `text` describes this expense and what should change about it. */
  onCorrect: (text: string, tabId: string) => void;
  onAdded: (added: AddedExpense) => void;
}) {
  const view = useTab(draft.tabId);
  const header = (
    <ScreenHeader
      left={
        onBack && (
          <IconButton label="Back to your text" onClick={onBack}>
            <ArrowLeft />
          </IconButton>
        )
      }
      title="Check it"
      subtitle={count > 1 ? `${index + 1} of ${count}` : undefined}
      right={
        count > 1 && (
          <Button size="inline" variant="link" className="px-3" onClick={onSkip}>
            Skip this one
          </Button>
        )
      }
    />
  );
  if (!view.tab) {
    return (
      <Screen header={header}>
        {view.query.isPending ? (
          <FormSkeleton />
        ) : (
          <QueryErrorCard onRetry={() => void view.query.refetch()} />
        )}
      </Screen>
    );
  }
  return (
    <DraftCard
      view={view}
      header={header}
      {...{ draft, start, onEdit, correcting, correctionError, onCorrect, onAdded }}
    />
  );
}

function DraftCard({
  view,
  draft,
  start,
  onEdit,
  header,
  correcting,
  correctionError,
  onCorrect,
  onAdded,
}: {
  view: TabView;
  draft: ExpenseDraft;
  start: CardStart;
  onEdit: (edits: ExpenseEdits) => void;
  header: React.ReactNode;
  correcting: boolean;
  correctionError: string | null;
  onCorrect: (text: string, tabId: string) => void;
  onAdded: (added: AddedExpense) => void;
}) {
  const online = useOnlineStatus();
  const [change, setChange] = useState("");
  const [initial] = useState((): ExpenseEdits => {
    if (start.edits) return start.edits;
    const { values, payerParticipantId, split } = draftFormDefaults(
      draft,
      view.people.map((p) => ({ id: p.participantId, userId: p.userId })),
    );
    return {
      amount: values.amount,
      currency: values.currency,
      description: values.description,
      date: values.expenseDate,
      participantIds: values.participantIds,
      payerId: payerParticipantId,
      split,
      repeat: start.repeat ?? null,
    };
  });
  const editor = useExpenseEditor({
    view,
    initial,
    onSave: async (expense) => {
      const result = await createExpense(view, expense, "ai");
      if ("problem" in result) return result.problem;
      onAdded(result.added);
      return null;
    },
  });
  const { edits, update, saving, save, payer } = editor;
  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;
  useEffect(() => {
    if (editor.changed) onEditRef.current(edits);
  }, [editor.changed, edits]);
  // Only the text is kept as a draft, not what was changed here.
  useHoldUpdates(!!start.edits || !!start.repeat || editor.changed || !!change.trim());

  return (
    <>
      <Screen
        header={header}
        className="flex flex-col px-3.5 pb-3 pt-1"
        footer={
          <form
            className="flex items-center gap-2 border-t border-border px-3.5 pb-[max(0.625rem,var(--safe-bottom))] pt-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!change.trim() || correcting || saving) return;
              const correction = ` Correction: ${change.trim()}`;
              const known = describeDraft(
                { ...edits, participantIds: editor.participantIds },
                editor.people,
                payer,
              );
              onCorrect(
                known.slice(0, AI_TEXT_MAX - correction.length) + correction,
                view.tab!.id,
              );
            }}
          >
            <Input
              aria-label="Change something in words"
              placeholder="Change something"
              autoComplete="off"
              enterKeyHint="send"
              maxLength={500}
              className="rounded-full border-transparent bg-card px-[18px]"
              value={change}
              onChange={(e) => setChange(e.target.value)}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Send"
              className="size-[50px]"
              disabled={!change.trim() || correcting || saving}
            >
              {correcting ? <Loader2 className="animate-spin" /> : <ArrowUp />}
            </Button>
          </form>
        }
      >
        <Card className="px-3.5 py-3 [--under:var(--card)]">
          {draft.warnings.map((warning) => (
            <p key={warning} className="flex gap-2 pb-2.5 text-[15px] text-negative-label">
              <CircleAlert size={18} className="mt-0.5 shrink-0" /> {warning}
            </p>
          ))}
          <input
            aria-label="What was it for?"
            placeholder="What was it for?"
            autoComplete="off"
            maxLength={500}
            value={edits.description}
            onChange={(e) => update({ description: e.target.value })}
            className="w-full bg-transparent font-display text-[23px] font-medium placeholder:text-muted-foreground focus:outline-none"
          />
          <div className="flex items-center">
            <AmountInput editor={editor} className="flex-1 text-[52px] leading-[1.15]" />
            <CurrencyButton editor={editor} />
          </div>
          <div className="mt-1.5 border-t border-white/8">
            <DetailRows editor={editor} repeat />
          </div>
          <FacePicker editor={editor} className="border-t border-white/8" />
        </Card>
        <div className="min-h-3 flex-1" />
        {correctionError && !editor.error && (
          <p role="alert" className="pb-2 text-center text-negative-label">
            {correctionError}
          </p>
        )}
        <AmountNote editor={editor} className="pb-2" />
        <Button size="lg" disabled={saving || correcting || !online} onClick={() => void save()}>
          <span className="truncate">
            {saving ? "Adding…" : online ? `Add to ${view.title}` : "You’re offline"}
          </span>
        </Button>
      </Screen>
      <ExpenseSheets editor={editor} repeat />
    </>
  );
}
