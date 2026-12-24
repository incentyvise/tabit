/** What the add-expense form reports once an expense is saved. */
export type CreatedExpense = {
  tabId: string;
  /** Missing only when the server's reply lacked the details. */
  expenseId?: string;
  description?: string;
  amount?: number;
  currency?: string;
};

/** The tab page, with the new expenses highlighted when their ids are known. */
export function addedExpensesHref(tabId: string, expenseIds: string[] = []): string {
  const ids = expenseIds.filter(Boolean);
  return ids.length > 0
    ? `/tabs/${encodeURIComponent(tabId)}?added=${ids.map(encodeURIComponent).join(",")}`
    : `/tabs/${encodeURIComponent(tabId)}`;
}

/**
 * Where to land after saving: the tab (new expenses highlighted) when they all
 * went to one tab, otherwise the activity feed. Null when nothing was saved.
 */
export function afterSaveHref(saved: readonly CreatedExpense[]): string | null {
  const [first] = saved;
  if (!first) return null;
  if (saved.some((s) => s.tabId !== first.tabId)) return "/activity";
  return addedExpensesHref(
    first.tabId,
    saved.flatMap((s) => (s.expenseId ? [s.expenseId] : [])),
  );
}

/** History-state key: the page the + button was tapped on. */
export const ADD_EXPENSE_FROM = "addExpenseFrom";

/**
 * True when the landing page is the page the user came from, so saving should
 * step back to it (then mark the new expense) rather than add a second copy.
 */
export function landsWhereStarted(
  href: string,
  cameFrom: string | null | undefined,
): boolean {
  return !!cameFrom && href.split("?")[0] === cameFrom;
}

/** Where Cancel goes when there is no in-app page to go back to. */
export function cancelFallbackHref(presetTabId: string | null | undefined): string {
  return presetTabId ? `/tabs/${encodeURIComponent(presetTabId)}` : "/tabs";
}
