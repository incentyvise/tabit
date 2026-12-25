import { useEffect, useRef, useState, type ReactNode } from "react";
import { Undo2, WifiOff } from "lucide-react";
import { AmountDisplay, NumberPad } from "@/components/number-pad";
import { Notice } from "@/components/rows";
import { Screen, ScreenFooter } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { restoreExpenseForm, type SavedExpenseForm } from "@/lib/expense-form";
import { formatAmount } from "@/lib/format-amount";
import { readDraft, useFormDraft } from "@/lib/form-drafts";
import { useKeyboardOpen } from "@/lib/use-app-viewport";
import { useOnlineStatus } from "@/lib/use-online-status";
import { createExpense, type AddedExpense } from "./create-expense";
import {
  AmountNote,
  CurrencyButton,
  DetailChips,
  ExpenseSheets,
  FacePicker,
} from "./expense-fields";
import { useExpenseEditor, type ExpenseEdits } from "./use-expense-editor";
import type { TabView } from "./use-tab";

/** Typed so far, kept when the expense moves to another tab. */
export type ExpenseStart = Partial<
  Pick<ExpenseEdits, "amount" | "currency" | "description" | "date">
>;

const blank = (view: TabView, start: ExpenseStart = {}): ExpenseEdits => ({
  amount: "",
  description: "",
  participantIds: null,
  payerId: null,
  split: null,
  repeat: null,
  ...start,
  currency: start.currency ?? view.currency,
  date: start.date ?? new Date(),
});

function restore(key: string, view: TabView): ExpenseEdits | null {
  const saved = readDraft<SavedExpenseForm>(key);
  if (!saved?.values) return null;
  const { values, payerParticipantId, split, repeat } = restoreExpenseForm(
    saved,
    view.current.map((p) => ({ id: p.participantId, userId: p.userId })),
  );
  const basics = {
    amount: values.amount,
    description: values.description,
    date: values.expenseDate,
  };
  // From another tab: its people mean nothing here, and neither does its own currency.
  if (saved.tabId !== view.tab?.id) {
    return blank(view, { ...basics, currency: saved.foreign ? values.currency : undefined });
  }
  return {
    ...basics,
    currency: values.currency,
    participantIds: values.participantIds,
    payerId: payerParticipantId,
    split,
    repeat,
  };
}

type AddExpenseFormProps = {
  view: TabView;
  header?: ReactNode;
  /** Which tab it goes to, on top. */
  tabRow?: ReactNode;
  start?: ExpenseStart;
  /** Where it's kept when the phone closes the app. */
  draftKey: string | null;
  /** Bring back what was kept. */
  restoreDraft?: boolean;
  onEdit?: (edits: ExpenseEdits) => void;
  onAdded: (added: AddedExpense) => void;
};

/** Amount first, with our own number keys so everything stays in view. */
export function AddExpenseForm(props: AddExpenseFormProps) {
  const { view, draftKey, restoreDraft = true, start } = props;
  const [restored, setRestored] = useState(() =>
    draftKey && restoreDraft ? restore(draftKey, view) : null,
  );
  return (
    <ExpenseForm
      key={restored ? "restored" : "new"}
      {...props}
      initial={restored ?? blank(view, start)}
      onStartOver={restored ? () => setRestored(null) : undefined}
    />
  );
}

function ExpenseForm({
  view,
  header,
  tabRow,
  draftKey,
  onEdit,
  onAdded,
  initial,
  onStartOver,
}: AddExpenseFormProps & { initial: ExpenseEdits; onStartOver?: () => void }) {
  const online = useOnlineStatus();
  const keyboardOpen = useKeyboardOpen();
  const descriptionRef = useRef<HTMLInputElement>(null);
  const editor = useExpenseEditor({
    view,
    initial,
    onSave: async (expense) => {
      const result = await createExpense(view, expense, "manual");
      if ("problem" in result) return result.problem;
      onAdded(result.added);
      return null;
    },
  });
  const { edits, update, participantIds, saving, save } = editor;

  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;
  useEffect(() => {
    onEditRef.current?.(edits);
  }, [edits]);

  useFormDraft(
    draftKey,
    {
      tabId: view.tab!.id,
      foreign: edits.currency !== view.currency,
      values: {
        amount: edits.amount,
        currency: edits.currency,
        description: edits.description,
        expenseDate: edits.date.toISOString(),
        participantIds,
      },
      payerParticipantId: edits.payerId,
      split: edits.split,
      repeat: edits.repeat,
    } satisfies SavedExpenseForm,
    edits.amount !== "" || edits.description !== "" || !!edits.split || !!edits.repeat,
    {
      label:
        [edits.description.trim(), edits.amount && formatAmount(Number(edits.amount), edits.currency)]
          .filter(Boolean)
          .join(", ") || "Your expense",
      href: `/expense/new?mode=form&tabId=${view.tab!.id}`,
    },
  );

  function submit() {
    if (edits.amount && !edits.description.trim()) descriptionRef.current?.focus();
    void save();
  }

  return (
    <>
      <Screen
        header={header}
        // Fades out at the bottom, so a big group reads as "scroll for more".
        className="flex flex-col pb-4 [mask-image:linear-gradient(to_top,transparent,black_1rem)]"
        footer={
          <>
            <AmountNote editor={editor} className="px-5 pb-1.5 short:pb-0" />
            {!keyboardOpen && (
              <NumberPad
                value={edits.amount}
                currency={edits.currency}
                onChange={(amount) => update({ amount })}
              />
            )}
            <ScreenFooter>
              {!online && (
                <Notice icon={WifiOff} tone="warning">
                  Kept on this device for 24 hours. Add it when you’re back online.
                </Notice>
              )}
              <Button size="lg" disabled={saving || !online} onClick={submit}>
                {saving ? "Adding…" : "Add expense"}
              </Button>
            </ScreenFooter>
          </>
        }
      >
        <div className="px-4">
          {/* Next to a keyboard there is only room for the expense itself. */}
          {!keyboardOpen && tabRow}
          {onStartOver && (
            <Notice
              icon={Undo2}
              title="We kept your unsaved expense"
              className="mt-2"
              action={
                <Button size="inline" variant="ghost" onClick={onStartOver}>
                  Start over
                </Button>
              }
            />
          )}
        </div>
        <div className="relative px-5 pb-2 pt-3 text-center short:pt-1.5">
          <div role="status" aria-label="Amount" className="flex min-h-[57px] items-center justify-center px-14">
            <AmountDisplay
              value={edits.amount}
              currency={edits.currency}
              caret={!keyboardOpen}
            />
          </div>
          <CurrencyButton editor={editor} className="absolute right-4 top-[18px]" />
          <input
            ref={descriptionRef}
            aria-label="What was it for?"
            placeholder="What was it for?"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={500}
            value={edits.description}
            onChange={(e) => update({ description: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.currentTarget.blur();
            }}
            className="h-11 w-full bg-transparent text-center text-[19px] placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
        <DetailChips editor={editor} />
        <FacePicker editor={editor} size={52} className="pb-0 pt-2" />
      </Screen>
      <ExpenseSheets editor={editor} repeat />
    </>
  );
}
