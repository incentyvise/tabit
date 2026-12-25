const PREFERENCE_KEY = "add_expense_preference";

/** Adding an expense in words, or by filling in the form. */
export type ExpenseMode = "write" | "form";

/** How it was done last. Stored as "ai" and "manual", also by older versions and on the server. */
export function lastExpenseMode(): ExpenseMode | null {
  try {
    const stored = localStorage.getItem(PREFERENCE_KEY);
    return stored === "ai" ? "write" : stored === "manual" ? "form" : null;
  } catch {
    return null;
  }
}

export function rememberExpenseMode(stored: "ai" | "manual"): void {
  try {
    localStorage.setItem(PREFERENCE_KEY, stored);
  } catch {
    // remembered until the page closes
  }
}
