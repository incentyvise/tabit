/**
 * The example tab in the homepage hero. Amounts are whole euros that divide
 * evenly between the four people, so the balance shown is always exact.
 */
export interface HeroExpense {
  label: string;
  amount: number;
  paidBy: string;
}

export const FREE_PLAN_DAILY_LIMIT = 4;
const PEOPLE = 4;

export const heroExpenses: HeroExpense[] = [
  { label: "Coffees", amount: 12, paidBy: "You" },
  { label: "Tram tickets", amount: 24, paidBy: "Alex" },
  { label: "Groceries", amount: 36, paidBy: "Mei" },
  { label: "Lunch", amount: 48, paidBy: "You" },
  { label: "Museum", amount: 40, paidBy: "Sam" },
  { label: "Gelato", amount: 16, paidBy: "You" },
  { label: "Dinner", amount: 96, paidBy: "Alex" },
];

/** Added one at a time by the "Add another" button, then repeated. */
export const moreExpenses: HeroExpense[] = [
  { label: "Taxi back", amount: 20, paidBy: "You" },
  { label: "Midnight snacks", amount: 12, paidBy: "Mei" },
  { label: "Ferry", amount: 28, paidBy: "You" },
  { label: "Sunscreen", amount: 8, paidBy: "Sam" },
  { label: "Beach chairs", amount: 32, paidBy: "You" },
  { label: "Second gelato", amount: 16, paidBy: "Alex" },
];

/** What you're owed (positive) or owe (negative), in euros. */
export function yourBalance(expenses: HeroExpense[]): number {
  return expenses.reduce(
    (sum, { amount, paidBy }) =>
      sum + (paidBy === "You" ? amount : 0) - amount / PEOPLE,
    0,
  );
}

export function balanceText(balance: number): string {
  if (balance === 0) return "You're settled up";
  const amount = `€${Math.abs(balance)}`;
  return balance > 0 ? `You're owed ${amount}` : `You owe ${amount}`;
}
