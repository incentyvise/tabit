import type { ExamplePerson } from "./people";

/**
 * The example tab in the homepage hero. Amounts are whole euros that divide
 * evenly between the four people, so the balance shown is always exact.
 */
export interface HeroExpense {
  label: string;
  amount: number;
  paidBy: ExamplePerson;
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

/** What one expense means for you: what the others owe you, or minus your share. */
export const yourPart = ({ amount, paidBy }: HeroExpense): number =>
  (paidBy === "You" ? amount : 0) - amount / PEOPLE;

/** What you're owed (positive) or owe (negative), in euros. */
export const yourBalance = (expenses: HeroExpense[]): number =>
  expenses.reduce((sum, expense) => sum + yourPart(expense), 0);

/** "+€9" or "−€6", as the app writes it. */
export const signed = (amount: number): string => `${amount < 0 ? "−" : "+"}€${Math.abs(amount)}`;

export function balanceText(balance: number): { label: string; amount: string } {
  if (balance === 0) return { label: "You’re all settled up", amount: "€0" };
  return { label: balance > 0 ? "You’re owed" : "You owe", amount: `€${Math.abs(balance)}` };
}
