import { trackEvent } from "@/lib/analytics";
import { api } from "@/lib/api-client";
import type { CreatedExpense } from "@/lib/expense-added";
import { buildExpenseCreateBody } from "@/lib/expense-form";
import type { ExpenseToSave } from "./use-expense-editor";
import type { TabView } from "./use-tab";

export type AddedExpense = CreatedExpense & {
  tabName: string;
  /** What was typed, which the server's reply may lack. */
  entered: { description: string; amount: number; currency: string };
  shares: ExpenseToSave["shares"];
};

export async function createExpense(
  view: TabView,
  { values, payerId, split, participants, repeat, shares }: ExpenseToSave,
  method: "ai" | "manual",
): Promise<{ added: AddedExpense } | { problem: string }> {
  const tabId = view.tab!.id;
  const body = buildExpenseCreateBody(values, payerId, split, participants);
  const result = await api.expenses.create(tabId, {
    ...body,
    ...(repeat ? { createRecurringRule: repeat } : {}),
  });
  if (!result.success) return { problem: result.error ?? "Couldn’t add the expense." };
  trackEvent("expense_created", {
    method,
    split: body.splitType,
    people: values.participantIds.length,
    foreign_currency: values.currency !== view.currency,
    recurring: !!repeat,
  });
  return {
    added: {
      tabId: result.tabId || tabId,
      expenseId: result.expenseId || undefined,
      description: result.description || undefined,
      amount: result.amount ?? undefined,
      currency: result.currency ?? undefined,
      tabName: view.title,
      entered: { description: body.description, amount: body.amount, currency: values.currency },
      shares,
    },
  };
}
