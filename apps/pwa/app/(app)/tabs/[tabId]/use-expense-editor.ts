import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PendingRecurringRuleWithoutTemplate } from "models";
import { useSheet } from "@/components/sheet";
import { splitId } from "@/components/split-sheet";
import {
  buildRecurringTemplate,
  validateExpenseFormValues,
  type ExpenseFormValues,
} from "@/lib/expense-form";
import { formSubmitError } from "@/lib/form-zod";
import { localNoon } from "@/lib/format-date";
import { preferencesQuery } from "@/lib/queries";
import { dayInZone, startRepeat, type Repeat } from "@/lib/repeat";
import { convertParts, round2, shareAmounts, type SplitConfig } from "@/lib/split";
import { useExpenseFxPreview } from "@/lib/use-expense-fx-preview";
import type { TabPerson, TabView } from "./use-tab";

export type ExpenseEdits = {
  amount: string;
  currency: string;
  description: string;
  date: Date;
  /** Null: everyone in the tab, whoever joins meanwhile. */
  participantIds: string[] | null;
  /** Null: you. */
  payerId: string | null;
  /** Exact amounts are in `currency`. */
  split: SplitConfig | null;
  repeat: Repeat | null;
};

export type ExpenseToSave = {
  values: ExpenseFormValues;
  payerId: string;
  /** Exact amounts in the tab's currency, which is how they're stored. */
  split: SplitConfig | null;
  participants: Array<{ id: string; userId: string | null }>;
  repeat: (PendingRecurringRuleWithoutTemplate & { template: Record<string, unknown> }) | null;
  /** Everyone involved with what they pay, for showing afterwards. */
  shares: Array<{ person: TabPerson; amount: number | null; paid: boolean }>;
};

/** One expense being written or changed: its values, sums, sheets and saving. */
export function useExpenseEditor({
  view,
  initial,
  originalSplit,
  onSave,
}: {
  view: TabView;
  initial: ExpenseEdits;
  /** Stored exact amounts, kept to the cent while total and split are unchanged. */
  originalSplit?: { split: SplitConfig; tabTotal: number; stored: SplitConfig };
  /** Resolves with what went wrong, or null when it was saved. */
  onSave: (expense: ExpenseToSave) => Promise<string | null>;
}) {
  const { tab, people, me, currency: tabCurrency } = view;
  const tabId = tab!.id;
  const { data: preferences } = useQuery(preferencesQuery());
  const [edits, setEdits] = useState(initial);
  // As it was on opening, like `initial`: a refetch gives new objects.
  const [original] = useState(originalSplit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sheets = {
    payer: useSheet("payer"),
    date: useSheet("date"),
    split: useSheet("split"),
    currency: useSheet("currency"),
    repeat: useSheet("repeat"),
  };

  const participantIds = useMemo(
    () => edits.participantIds ?? people.map((p) => p.participantId),
    [edits.participantIds, people],
  );
  const payerId = edits.payerId ?? me?.participantId ?? people[0]?.participantId ?? "";
  const payer = people.find((p) => p.participantId === payerId);

  const fx = useExpenseFxPreview({
    tabId,
    tabCurrency,
    amount: edits.amount,
    currency: edits.currency,
    expenseDateMs: edits.date.getTime(),
  });
  const total = fx.parsedAmount;
  const foreign = edits.currency !== tabCurrency;

  /** Per split id, in the expense's currency. */
  const shares = useMemo(() => {
    const ids = participantIds.map(
      (id) => people.find((p) => p.participantId === id)?.userId ?? id,
    );
    return total === null ? null : shareAmounts(total, ids, edits.split);
  }, [participantIds, people, total, edits.split]);

  function update(patch: Partial<ExpenseEdits>) {
    setError(null);
    setEdits((e) => ({ ...e, ...patch }));
  }

  function togglePerson(participantId: string) {
    const next = participantIds.includes(participantId)
      ? participantIds.filter((id) => id !== participantId)
      : [...participantIds, participantId];
    if (next.length === 0) {
      setError("At least one person has to share it.");
      return;
    }
    // Shares were set for these people; with others they'd be wrong.
    update({ participantIds: next, split: null });
  }

  function openRepeat() {
    if (payer && !payer.userId) {
      setError("Repeating expenses need a payer with an account.");
      return;
    }
    setError(null);
    sheets.repeat.show();
  }

  /** The split as it's stored, or what's wrong with it. */
  function storedSplit(): SplitConfig | null | string {
    const { split } = edits;
    if (split?.splitType !== "custom") return split;
    const parts = split.splits.map((s) => s.amount);
    if (Math.abs(round2(parts.reduce((a, b) => a + b, 0)) - total!) > 0.005) {
      return "The exact amounts don’t add up to the total any more. Open the split to fix it.";
    }
    if (!foreign) return split;
    if (fx.tabTotalForSplit === null) {
      return fx.fxPreviewLoading
        ? "Getting the exchange rate. Try again in a moment."
        : "We couldn’t get the exchange rate for that day. Split it another way, or try again.";
    }
    if (
      original &&
      split === original.split &&
      Math.abs(fx.tabTotalForSplit - original.tabTotal) < 0.005
    ) {
      return original.stored;
    }
    const converted = convertParts(parts, total!, fx.tabTotalForSplit);
    return {
      splitType: "custom",
      splits: split.splits.map((s, i) => ({ userId: s.userId, amount: converted[i]! })),
    };
  }

  /** Returns false when something has to be filled in or fixed first. */
  async function save(): Promise<boolean> {
    if (saving) return false;
    const values: ExpenseFormValues = {
      amount: edits.amount,
      currency: edits.currency,
      description: edits.description,
      expenseDate: edits.date,
      participantIds,
    };
    const participants = people.map((p) => ({ id: p.participantId, userId: p.userId }));
    const split = total === null ? null : storedSplit();
    if (typeof split === "string") {
      setError(split);
      return false;
    }
    const problems = validateExpenseFormValues(tabId, values, payerId, split, participants);
    if (problems) {
      setError(formSubmitError(problems.form) ?? Object.values(problems.fields)[0] ?? "Check the details.");
      return false;
    }
    let repeat: ExpenseToSave["repeat"] = null;
    if (edits.repeat) {
      if (!payer?.userId) {
        setError("Repeating expenses need a payer with an account.");
        return false;
      }
      const { date } = edits;
      const saved = date.getHours() === 0 && date.getMinutes() === 0 ? localNoon(date) : date;
      repeat = {
        ...startRepeat(edits.repeat, dayInZone(saved, preferences?.timezone)),
        template: buildRecurringTemplate(values, payerId, split, participants),
      };
    }

    setError(null);
    setSaving(true);
    const problem = await onSave({
      values,
      payerId,
      split,
      participants,
      repeat,
      shares: people
        .filter((p) => p.participantId === payerId || participantIds.includes(p.participantId))
        .map((p) => ({
          person: p,
          paid: p.participantId === payerId,
          amount: shares?.get(splitId(p)) ?? null,
        })),
    });
    if (problem) {
      setError(problem);
      setSaving(false);
      return false;
    }
    return true;
  }

  return {
    view,
    edits,
    update,
    total,
    fx,
    foreign,
    participantIds,
    payer,
    shareOf: (p: TabPerson) =>
      participantIds.includes(p.participantId) ? (shares?.get(splitId(p)) ?? null) : null,
    togglePerson,
    openRepeat,
    sheets,
    save,
    saving,
    error,
  };
}

export type ExpenseEditor = ReturnType<typeof useExpenseEditor>;
