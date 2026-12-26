import { currencyDecimals } from "@/lib/number-pad";

/** Below this an amount is rounding, not money owed. */
const EPSILON = 0.005;

export type HomeDebt = {
  /** User id, or participant id for someone without an account. */
  personId: string;
  name: string;
  placeholder: boolean;
  /** Positive: they owe you. Negative: you owe them. */
  amount: number;
  currency: string;
  tabId: string;
  /** Their own tab with you, which is where a tap on them should lead. */
  direct: boolean;
};

type GroupTab = {
  id: string;
  currency: string;
  debts?: Array<{
    participantId: string;
    userId: string | null;
    name: string | null;
    username: string | null;
    amount: number;
  }>;
};

type FriendTab = {
  id: string;
  currency: string;
  balance: number;
  friend: { id: string; name: string | null; username: string | null };
};

function firstName(name: string | null, username: string | null): string {
  return name?.trim().split(/\s+/)[0] || username || "Someone";
}

export function collectDebts(
  groups: readonly GroupTab[],
  friends: readonly FriendTab[],
): HomeDebt[] {
  return [
    ...friends.map((f) => ({
      personId: f.friend.id,
      name: firstName(f.friend.name, f.friend.username),
      placeholder: false,
      amount: f.balance,
      currency: f.currency,
      tabId: f.id,
      direct: true,
    })),
    ...groups.flatMap((g) =>
      (g.debts ?? []).map((d) => ({
        personId: d.userId ?? d.participantId,
        name: firstName(d.name, d.username),
        placeholder: d.userId === null,
        amount: d.amount,
        currency: g.currency,
        tabId: g.id,
        direct: false,
      })),
    ),
  ].filter((d) => Math.abs(d.amount) >= EPSILON || d.direct);
}

export type PersonTotal = {
  id: string;
  name: string;
  placeholder: boolean;
  /** Always positive; the side it's on says who owes. */
  amount: number;
  tabId: string;
};

export type HomeTotals = {
  currency: string;
  /** Some amounts were converted from another currency. */
  approximate: boolean;
  owed: PersonTotal[];
  owe: PersonTotal[];
  owedTotal: number;
  oweTotal: number;
  /** Currencies without an exchange rate, kept out of the totals. */
  unconverted: Array<{ currency: string; owed: number; owe: number }>;
};

function usedCurrencies(debts: readonly HomeDebt[]): string[] {
  return [
    ...new Set(
      debts.filter((d) => Math.abs(d.amount) >= EPSILON).map((d) => d.currency),
    ),
  ];
}

/** The currency totals are shown in, and the ones that need a rate to it. */
export function totalsCurrency(
  debts: readonly HomeDebt[],
  defaultCurrency: string,
): { currency: string; needRates: string[] } {
  const used = usedCurrencies(debts);
  const currency = used.length === 1 ? used[0]! : defaultCurrency;
  return { currency, needRates: used.filter((c) => c !== currency).sort() };
}

/**
 * Adds everything up per person over all tabs. Someone who owes you in one tab
 * and is owed in another shows once, on the side of the difference.
 */
export function homeTotals(
  debts: readonly HomeDebt[],
  currency: string,
  rates: Readonly<Record<string, number>>,
): HomeTotals {
  const scale = 10 ** currencyDecimals(currency);
  const round = (n: number) => Math.round(n * scale) / scale;
  const people = new Map<
    string,
    { debt: HomeDebt; net: number; biggest: number }
  >();
  const unconverted = new Map<string, { owed: number; owe: number }>();
  let approximate = false;

  for (const d of debts) {
    const rate = d.currency === currency ? 1 : rates[d.currency];
    if (rate === undefined) {
      if (Math.abs(d.amount) < EPSILON) continue;
      const sides = unconverted.get(d.currency) ?? { owed: 0, owe: 0 };
      if (d.amount > 0) sides.owed += d.amount;
      else sides.owe -= d.amount;
      unconverted.set(d.currency, sides);
      continue;
    }
    if (d.currency !== currency && Math.abs(d.amount) >= EPSILON) approximate = true;
    const value = d.amount * rate;
    const person = people.get(d.personId);
    if (!person) {
      people.set(d.personId, { debt: d, net: value, biggest: Math.abs(value) });
      continue;
    }
    person.net += value;
    // Their own tab wins, otherwise the tab with the most money in it.
    if (
      !person.debt.direct &&
      (d.direct || Math.abs(value) > person.biggest)
    ) {
      person.debt = d;
      person.biggest = Math.abs(value);
    }
  }

  const side = (sign: 1 | -1): PersonTotal[] =>
    [...people.entries()]
      .map(([id, p]) => ({
        id,
        name: p.debt.name,
        placeholder: p.debt.placeholder,
        amount: round(p.net * sign),
        tabId: p.debt.tabId,
      }))
      .filter((p) => p.amount > 0)
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const sum = (list: PersonTotal[]) => round(list.reduce((t, p) => t + p.amount, 0));

  const owed = side(1);
  const owe = side(-1);
  return {
    currency,
    approximate,
    owed,
    owe,
    owedTotal: sum(owed),
    oweTotal: sum(owe),
    unconverted: [...unconverted].map(([code, sides]) => ({
      currency: code,
      ...sides,
    })),
  };
}

/** Three faces fit on a card. More than that: the two biggest, and a count of the rest. */
export function splitFaces(people: PersonTotal[]): {
  faces: PersonTotal[];
  rest: PersonTotal[];
} {
  return people.length <= 3
    ? { faces: people, rest: [] }
    : { faces: people.slice(0, 2), rest: people.slice(2) };
}

export type HomeSort = "owing" | "recent" | "expenses" | "name";

export type HomeItem = {
  id: string;
  name: string;
  /** Only for a tab with one friend; null when they have none. */
  username?: string | null;
  /** Without you. */
  people: Array<{ id: string; name?: string | null; placeholder?: boolean }>;
  balance: number;
  currency: string;
  expenseCount: number;
  /** Latest expense or payment, whichever is newer. */
  lastExpenseDate: string | null;
  isSettled: boolean;
  archived: boolean;
};

const time = (i: HomeItem) =>
  i.lastExpenseDate ? new Date(i.lastExpenseDate).getTime() : 0;
const byRecent = (a: HomeItem, b: HomeItem) =>
  time(b) - time(a) || a.name.localeCompare(b.name);

export function sortHomeItems(items: readonly HomeItem[], sort: HomeSort): HomeItem[] {
  const by: Record<HomeSort, (a: HomeItem, b: HomeItem) => number> = {
    owing: (a, b) => Math.abs(b.balance) - Math.abs(a.balance) || byRecent(a, b),
    recent: byRecent,
    expenses: (a, b) => b.expenseCount - a.expenseCount || byRecent(a, b),
    name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  };
  return [...items].sort(by[sort]);
}

/** List sections for "Who owes whom"; the other orders are one plain list. */
export function sectionHomeItems(items: readonly HomeItem[]) {
  return {
    owed: items.filter((i) => i.balance >= EPSILON),
    owe: items.filter((i) => i.balance <= -EPSILON),
    even: items.filter((i) => Math.abs(i.balance) < EPSILON),
  };
}
