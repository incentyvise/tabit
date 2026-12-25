import {
  createExpenseSchema,
  type ExpenseDraft,
} from "models";
import {
  fieldError,
  formError,
  zodFieldErrors,
  type FormFieldErrors,
} from "@/lib/form-zod";
import { localNoon } from "@/lib/format-date";
import { currencyDecimals } from "@/lib/number-pad";
import type { Repeat } from "@/lib/repeat";
import { convertParts, type SplitConfig } from "@/lib/split";

export function parseExpenseAmount(value: string): number | null {
  const num = parseFloat(value);
  if (isNaN(num) || num < 0.01) return null;
  return num;
}

export type ExpenseFormValues = {
  amount: string;
  currency: string;
  description: string;
  expenseDate: Date;
  participantIds: string[];
};

/** What the form starts with when it opens on a draft read from text. */
export function draftFormDefaults(
  draft: ExpenseDraft,
  tabParticipants: TabParticipant[],
): {
  values: ExpenseFormValues;
  payerParticipantId: string;
  /** Exact amounts are in the expense's currency, like everything in the form. */
  split: SplitConfig | null;
} {
  const [year, month, day] = draft.date.split("-").map(Number);
  const picked = new Date(year!, month! - 1, day!);
  const now = new Date();
  const isToday = picked.toDateString() === now.toDateString();
  const { split } = draft;
  // Split lines go by user id, or participant id for placeholders.
  const lineId = (participantId: string) =>
    tabParticipants.find((p) => p.id === participantId)?.userId ?? participantId;
  return {
    values: {
      amount: draft.amount == null ? "" : draft.amount.toFixed(currencyDecimals(draft.currency)),
      currency: draft.currency,
      description: draft.description,
      expenseDate: isToday ? now : picked,
      participantIds: draft.participantIds,
    },
    payerParticipantId: draft.payerParticipantId,
    split:
      split.splitType === "equal"
        ? null
        : split.splitType === "custom"
          ? {
              splitType: "custom",
              splits: split.splits.map((s) => ({ userId: lineId(s.participantId), amount: s.amount })),
            }
          : {
              splitType: split.splitType,
              splits: split.splits.map((s) => ({ userId: lineId(s.participantId), weight: s.weight })),
            },
  };
}

type TabParticipant = {
  id: string;
  userId: string | null;
};

/** A half-filled form, as kept by `useFormDraft` (so plain JSON). */
export type SavedExpenseForm = {
  values: Omit<ExpenseFormValues, "expenseDate"> & { expenseDate: string };
  payerParticipantId: string | null;
  split: SplitConfig | null;
  repeat: Repeat | null;
  tabId: string;
  /** Paid in another currency than the tab's, so it means the same in any tab. */
  foreign?: boolean;
};

/** The kept form, minus anyone who has left the tab since. */
export function restoreExpenseForm(
  saved: SavedExpenseForm,
  tabParticipants: TabParticipant[],
) {
  const exists = (id: string | null) => tabParticipants.some((p) => p.id === id);
  const participantIds = saved.values.participantIds.filter(exists);
  const everyoneStillHere =
    participantIds.length === saved.values.participantIds.length &&
    participantIds.length > 0;
  return {
    values: {
      ...saved.values,
      expenseDate: new Date(saved.values.expenseDate),
      participantIds: participantIds.length
        ? participantIds
        : tabParticipants.map((p) => p.id),
    },
    payerParticipantId: exists(saved.payerParticipantId)
      ? saved.payerParticipantId
      : null,
    split: everyoneStillHere ? (saved.split ?? null) : null,
    repeat: saved.repeat ?? null,
  };
}

type SplitSource = {
  splitType: string;
  /** In the tab's currency, and as entered. */
  amount: number;
  originalAmount: number;
  splits: Array<{
    userId: string | null;
    participantId: string | null;
    amount: number;
    weight: number | null;
  }>;
};

/**
 * How a saved expense was split. Exact amounts are stored in the tab's
 * currency; `entered` has them in the expense's, as the form shows them.
 */
export function splitOfExpense(expense: SplitSource): {
  entered: SplitConfig | null;
  stored: SplitConfig | null;
} {
  const { splitType, splits } = expense;
  const id = (s: SplitSource["splits"][0]) => s.userId ?? s.participantId ?? "";
  if (splitType === "equal") return { entered: null, stored: null };
  if (
    (splitType === "percent" || splitType === "shares") &&
    splits.every((s) => s.weight != null)
  ) {
    const split = {
      splitType: splitType as "percent" | "shares",
      splits: splits.map((s) => ({ userId: id(s), weight: s.weight! })),
    };
    return { entered: split, stored: split };
  }
  const amounts = splits.map((s) => s.amount);
  if (amounts.length === 0) return { entered: null, stored: null };
  const exact = (parts: number[]): SplitConfig => ({
    splitType: "custom",
    splits: splits.map((s, i) => ({ userId: id(s), amount: parts[i]! })),
  });
  return {
    entered: exact(convertParts(amounts, expense.amount, expense.originalAmount)),
    stored: exact(amounts),
  };
}

type ExpensePayerSource = {
  paidByParticipantId?: string | null;
  paidById: string | null;
  paidBy: { id: string };
};

export function resolveExpensePayerParticipantId(
  expense: ExpensePayerSource,
  tabParticipants: TabParticipant[],
): string {
  if (tabParticipants.length === 0) return "";

  const isValid = (id: string) => tabParticipants.some((p) => p.id === id);

  if (expense.paidByParticipantId && isValid(expense.paidByParticipantId)) {
    return expense.paidByParticipantId;
  }

  if (expense.paidById) {
    const byUserId = tabParticipants.find(
      (p) => p.userId != null && p.userId === expense.paidById,
    )?.id;
    if (byUserId) return byUserId;

    if (isValid(expense.paidById)) return expense.paidById;
  }

  const byPaidByUser = tabParticipants.find(
    (p) => p.userId === expense.paidBy.id || p.id === expense.paidBy.id,
  )?.id;
  if (byPaidByUser) return byPaidByUser;

  return tabParticipants[0]!.id;
}

export function validateExpenseFormValues(
  tabId: string,
  value: ExpenseFormValues,
  paidByParticipantId: string,
  splitConfig: SplitConfig | null,
  tabParticipants: TabParticipant[],
): FormFieldErrors | undefined {
  if (!paidByParticipantId.trim()) {
    return formError("Choose who paid.");
  }

  const parsedAmount = parseExpenseAmount(value.amount);
  if (parsedAmount === null) {
    return fieldError("amount", "Enter an amount.");
  }
  if (!value.description.trim()) {
    return fieldError("description", "Say what it was for.");
  }
  if (value.participantIds.length < 1) {
    return formError("Choose who it’s split with.");
  }
  if (
    value.participantIds.length === 1 &&
    value.participantIds[0] === paidByParticipantId
  ) {
    return formError("Add someone besides the person who paid.");
  }

  const payerParticipant = tabParticipants.find(
    (p) => p.id === paidByParticipantId,
  );
  const payerPayload =
    payerParticipant?.userId != null
      ? { paidById: payerParticipant.userId }
      : { paidByParticipantId };

  const base = {
    tabId,
    amount: parsedAmount,
    currency: value.currency,
    description: value.description.trim(),
    expenseDate: value.expenseDate,
    ...payerPayload,
  };

  const mapPayerZodErrors = (
    errors: FormFieldErrors | undefined,
  ): FormFieldErrors | undefined => {
    // The payer picker isn't a form field, so its message goes in the alert.
    return errors?.fields.paidById ? formError(errors.fields.paidById) : errors;
  };

  if (splitConfig == null || splitConfig.splitType === "equal") {
    return mapPayerZodErrors(
      zodFieldErrors(createExpenseSchema, {
        ...base,
        splitType: "equal" as const,
      }),
    );
  }

  if (splitConfig.splitType === "custom") {
    return mapPayerZodErrors(
      zodFieldErrors(createExpenseSchema, {
        ...base,
        splitType: "custom" as const,
        splits: splitConfig.splits,
      }),
    );
  }

  return mapPayerZodErrors(
    zodFieldErrors(createExpenseSchema, {
      ...base,
      splitType: splitConfig.splitType,
      splits: splitConfig.splits.map((s) => ({
        userId: s.userId,
        weight: s.weight,
      })),
    }),
  );
}

/**
 * The calendar gives local midnight, which is the day before in UTC for anyone
 * east of it. Save a picked day as midday so every timezone nearby agrees.
 */
function expenseDateToSave(date: Date): string {
  const isPickedDay =
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0;
  return (isPickedDay ? localNoon(date) : date).toISOString();
}

export function buildExpenseCreateBody(
  value: ExpenseFormValues,
  paidByParticipantId: string,
  splitConfig: SplitConfig | null,
  tabParticipants: TabParticipant[],
) {
  const parsedAmount = parseExpenseAmount(value.amount)!;
  const participantIdsList = value.participantIds;
  const payerParticipant = tabParticipants.find(
    (p) => p.id === paidByParticipantId,
  );
  const payerPayload =
    payerParticipant?.userId != null
      ? { paidById: payerParticipant.userId }
      : { paidByParticipantId };

  if (splitConfig == null || splitConfig.splitType === "equal") {
    return {
      amount: parsedAmount,
      currency: value.currency,
      description: value.description.trim(),
      ...payerPayload,
      splitType: "equal" as const,
      participantIds: participantIdsList,
      expenseDate: expenseDateToSave(value.expenseDate),
    };
  }

  if (splitConfig.splitType === "custom") {
    return {
      amount: parsedAmount,
      currency: value.currency,
      description: value.description.trim(),
      ...payerPayload,
      splitType: "custom" as const,
      participantIds: participantIdsList,
      splits: splitConfig.splits,
      expenseDate: expenseDateToSave(value.expenseDate),
    };
  }

  return {
    amount: parsedAmount,
    currency: value.currency,
    description: value.description.trim(),
    ...payerPayload,
    splitType: splitConfig.splitType,
    participantIds: participantIdsList,
    splits: splitConfig.splits.map((s) => ({
      userId: s.userId,
      weight: s.weight,
    })),
    expenseDate: expenseDateToSave(value.expenseDate),
  };
}

/** What each future occurrence repeats: the expense without its date. */
export function buildRecurringTemplate(
  ...args: Parameters<typeof buildExpenseCreateBody>
) {
  const { expenseDate: _date, ...template } = buildExpenseCreateBody(...args);
  return template;
}

export function buildExpenseUpdateBody(
  value: ExpenseFormValues,
  paidByParticipantId: string,
  splitConfig: SplitConfig | null,
) {
  const parsedAmount = parseExpenseAmount(value.amount)!;
  const participantIdsList = value.participantIds;

  if (splitConfig == null || splitConfig.splitType === "equal") {
    return {
      amount: parsedAmount,
      currency: value.currency,
      description: value.description.trim(),
      paidByParticipantId,
      splitType: "equal" as const,
      expenseDate: expenseDateToSave(value.expenseDate),
      participantIds: participantIdsList,
    };
  }

  if (splitConfig.splitType === "custom") {
    return {
      amount: parsedAmount,
      currency: value.currency,
      description: value.description.trim(),
      paidByParticipantId,
      splitType: "custom" as const,
      expenseDate: expenseDateToSave(value.expenseDate),
      participantIds: participantIdsList,
      splits: splitConfig.splits,
    };
  }

  return {
    amount: parsedAmount,
    currency: value.currency,
    description: value.description.trim(),
    paidByParticipantId,
    splitType: splitConfig.splitType,
    expenseDate: expenseDateToSave(value.expenseDate),
    participantIds: participantIdsList,
    splits: splitConfig.splits.map((s) => ({
      userId: s.userId,
      weight: s.weight,
    })),
  };
}
