// The maths behind /tools. Amounts are whole minor units (cents), so shares
// always add up to the total.
import { CURATED_CURRENCIES, type CurrencyCode, getCurrency } from "@shared/currencies";
import { simplifyDebts } from "@shared/simplify-debts";

export const digitsOf = (currency: string) => getCurrency(currency)?.decimal_digits ?? 2;

/** Reads what someone typed, such as "1,200.50" or "12,50". Signs and symbols are ignored, and anything unreadable is 0. */
export function parseNumber(text: string): number {
  const trimmed = text.replace(/[^\d.,]/g, "");
  const decimalComma = /^\d+,\d{1,2}$/.test(trimmed);
  const value = Number(decimalComma ? trimmed.replace(",", ".") : trimmed.replaceAll(",", ""));
  return Number.isFinite(value) ? value : 0;
}

export const toMinor = (text: string, currency: string) =>
  Math.round(parseNumber(text) * 10 ** digitsOf(currency));

/** Splits a total by weight. Leftover cents go to the largest remainders, so nothing is lost. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const exact = weights.map((weight) => (total * weight) / sum);
  const shares = exact.map(Math.floor);
  const left = total - shares.reduce((a, b) => a + b, 0);
  exact
    .map((value, index) => ({ index, remainder: value - shares[index]! }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
    .slice(0, left)
    .forEach(({ index }) => shares[index]!++);
  return shares;
}

export interface Person {
  id: number;
  name: string;
}

/** Names as typed, with "Person 2" for blanks. */
export const nameOf = (people: Person[], index: number) => people[index]?.name.trim() || `Person ${index + 1}`;

/** A cost shared by everyone except the people listed, so someone added later is included. */
interface Shared {
  id: number;
  what: string;
  amount: string;
  except: number[];
}

export interface BillState {
  currency: string;
  mode: string;
  amount: string;
  count: string;
  people: Person[];
  items: Shared[];
  tax: string;
  tip: string;
  discount: string;
}

const MAX_PEOPLE = 100;

export function splitBill(bill: BillState) {
  const { currency, people } = bill;
  const byItem = bill.mode === "items";
  const items = bill.items.map((item) => ({
    amount: toMinor(item.amount, currency),
    sharers: people.filter(({ id }) => !item.except.includes(id)),
  }));
  const subtotal = byItem ? items.reduce((sum, { amount }) => sum + amount, 0) : toMinor(bill.amount, currency);
  const tax = toMinor(bill.tax, currency);
  const tip = Math.round((subtotal * parseNumber(bill.tip)) / 100);
  const discount = Math.min(toMinor(bill.discount, currency), subtotal + tax + tip);
  const total = subtotal + tax + tip - discount;

  const weights = byItem
    ? people.map(({ id }) =>
        items.reduce(
          (sum, { amount, sharers }) => (sharers.some((person) => person.id === id) ? sum + amount / sharers.length : sum),
          0,
        ),
      )
    : Array.from({ length: Math.min(MAX_PEOPLE, Math.max(1, Math.floor(parseNumber(bill.count)))) }, () => 1);

  return {
    subtotal,
    tax,
    tip,
    discount,
    total,
    shares: allocate(total, weights),
    /** An item nobody is sharing can't be split. */
    unshared: byItem && items.some(({ amount, sharers }) => amount > 0 && sharers.length === 0),
  };
}

export interface RentState {
  currency: string;
  mode: string;
  rent: string;
  homeSize: string;
  people: (Person & { income: string; room: string })[];
}

export function splitRent(state: RentState) {
  const rent = toMinor(state.rent, state.currency);
  const rooms = state.people.map(({ room }) => parseNumber(room));
  const bedrooms = rooms.reduce((a, b) => a + b, 0);
  // Space outside the bedrooms is everyone's, so it's shared equally.
  const common = Math.max(0, parseNumber(state.homeSize) - bedrooms);

  let weights = state.people.map(() => 1);
  if (state.mode === "income") weights = state.people.map(({ income }) => parseNumber(income));
  if (state.mode === "room" && bedrooms > 0) weights = rooms.map((room) => room + common / rooms.length);

  return { rent, shares: allocate(rent, weights), ready: weights.some((weight) => weight > 0) };
}

export interface TripState {
  currency: string;
  people: Person[];
  expenses: (Shared & { payer: number })[];
}

export function settleTrip({ currency, people, expenses }: TripState) {
  const scale = 10 ** digitsOf(currency);
  const paid = people.map(() => 0);
  const owed = people.map(() => 0);
  let total = 0;
  let unshared = false;

  for (const expense of expenses) {
    const amount = toMinor(expense.amount, currency);
    const payer = people.findIndex(({ id }) => id === expense.payer);
    const weights = people.map(({ id }) => (expense.except.includes(id) ? 0 : 1));
    if (amount === 0 || payer < 0) continue;
    if (!weights.includes(1)) {
      unshared = true;
      continue;
    }
    total += amount;
    paid[payer]! += amount;
    allocate(amount, weights).forEach((share, index) => (owed[index]! += share));
  }

  const balances = people.map((_, index) => paid[index]! - owed[index]!);
  const { transfers } = simplifyDebts(
    balances.map((balance, index) => ({ participantId: String(index), amount: balance / scale })),
    { currency },
  );
  return {
    total,
    unshared,
    paid,
    balances,
    transfers: transfers.map(({ fromParticipantId, toParticipantId, amount }) => ({
      from: Number(fromParticipantId),
      to: Number(toParticipantId),
      amount: Math.round(amount * scale),
    })),
  };
}

const MAX_ROWS = 100;

/** Whether a value from a link has the same shape as the calculator's own state. */
function sameShape(value: unknown, example: unknown): boolean {
  if (Array.isArray(example)) {
    return (
      Array.isArray(value) &&
      value.length <= MAX_ROWS &&
      value.every((item) => sameShape(item, example[0] ?? 0))
    );
  }
  if (typeof example === "object" && example !== null) {
    return (
      typeof value === "object" &&
      value !== null &&
      Object.entries(example).every(([key, part]) => sameShape((value as Record<string, unknown>)[key], part))
    );
  }
  return typeof value === typeof example;
}

/** State goes in the URL fragment: it isn't sent to a server, and doesn't make duplicate pages. */
export const encodeState = (state: object) => `#${encodeURIComponent(JSON.stringify(state))}`;

export function decodeState<State extends { currency: string; people: Person[] }>(
  hash: string,
  example: State,
): State | undefined {
  try {
    const value: unknown = JSON.parse(decodeURIComponent(hash.slice(1)));
    if (!sameShape(value, example)) return undefined;
    const state = value as State;
    const known = CURATED_CURRENCIES.includes(state.currency as CurrencyCode);
    return known && state.people.length > 0 ? state : undefined;
  } catch {
    return undefined;
  }
}
