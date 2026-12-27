import { describe, expect, it } from "vitest";
import {
  collectDebts,
  homeTotals,
  sectionHomeItems,
  sortHomeItems,
  splitFaces,
  totalsCurrency,
  type HomeItem,
} from "./home-balances";

const friend = (id: string, balance: number, currency = "EUR") => ({
  id: `tab-${id}`,
  currency,
  balance,
  friend: { id, name: `${id} Last`, username: null },
});
const group = (id: string, debts: Array<[string, number]>, currency = "EUR") => ({
  id,
  currency,
  debts: debts.map(([who, amount]) => ({
    participantId: `p-${who}`,
    userId: who.startsWith("ph") ? null : who,
    name: who,
    username: null,
    amount,
  })),
});

describe("homeTotals", () => {
  it("counts each person once, over all tabs", () => {
    const debts = collectDebts(
      [group("trip", [["maya", 47.27], ["jonas", 58.07]])],
      [friend("maya", 38.15), friend("jonas", -98.75)],
    );
    const t = homeTotals(debts, "EUR", {});
    expect(t.owed).toEqual([
      { id: "maya", name: "maya", placeholder: false, amount: 85.42, href: "/friends/maya" },
    ]);
    expect(t.owe.map((p) => [p.id, p.amount])).toEqual([["jonas", 40.68]]);
    expect([t.owedTotal, t.oweTotal, t.approximate]).toEqual([85.42, 40.68, false]);
  });

  it("opens a person's page, not one of the tabs you share", () => {
    const debts = collectDebts([group("trip", [["maya", 5]]), group("flat", [["maya", 9]])], []);
    expect(homeTotals(debts, "EUR", {}).owed.map((p) => p.href)).toEqual(["/friends/maya"]);
  });

  it("drops people who come out even", () => {
    const debts = collectDebts([group("trip", [["maya", 5]])], [friend("maya", -5)]);
    const t = homeTotals(debts, "EUR", {});
    expect([...t.owed, ...t.owe]).toEqual([]);
  });

  it("keeps people without an account apart from users", () => {
    const debts = collectDebts([group("trip", [["ph1", 5]])], []);
    expect(homeTotals(debts, "EUR", {}).owed[0]).toMatchObject({
      id: "p-ph1",
      placeholder: true,
      // They only exist in that tab.
      href: "/tabs/trip",
    });
  });

  it("uses the only currency in use, whatever the default is", () => {
    const debts = collectDebts([], [friend("a", 10, "USD"), friend("b", 0, "INR")]);
    expect(totalsCurrency(debts, "EUR")).toEqual({ currency: "USD", needRates: [] });
  });

  it("converts to the default currency and says so", () => {
    const debts = collectDebts([], [friend("a", 10, "USD"), friend("b", -5)]);
    expect(totalsCurrency(debts, "EUR")).toEqual({
      currency: "EUR",
      needRates: ["USD"],
    });
    const t = homeTotals(debts, "EUR", { USD: 0.87 });
    expect([t.owedTotal, t.oweTotal, t.approximate]).toEqual([8.7, 5, true]);
  });

  it("lists a currency without a rate separately", () => {
    const debts = collectDebts([], [friend("a", 10, "USD"), friend("b", -5)]);
    const t = homeTotals(debts, "EUR", {});
    expect(t.owedTotal).toBe(0);
    expect(t.unconverted).toEqual([{ currency: "USD", owed: 10, owe: 0 }]);
  });
});

describe("splitFaces", () => {
  const people = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: String(i),
      name: String(i),
      placeholder: false,
      amount: n - i,
      href: "/friends/t",
    }));
  it("shows up to three people", () => {
    expect(splitFaces(people(3)).rest).toEqual([]);
  });
  it("groups the rest from the fourth person on", () => {
    const { faces, rest } = splitFaces(people(6));
    expect([faces.length, rest.length]).toEqual([2, 4]);
  });
});

describe("home list", () => {
  const item = (id: string, balance: number, count: number, date: string): HomeItem => ({
    id,
    name: id,
    people: [],
    balance,
    currency: "EUR",
    expenseCount: count,
    lastExpenseDate: date,
    isSettled: false,
    archived: false,
  });
  const items = [
    item("b", 5, 3, "2026-12-01"),
    item("a", -20, 1, "2026-12-03"),
    item("c", 0, 9, "2026-12-02"),
  ];
  const ids = (list: HomeItem[]) => list.map((i) => i.id).join("");

  it("sorts", () => {
    expect(ids(sortHomeItems(items, "owing"))).toBe("abc");
    expect(ids(sortHomeItems(items, "recent"))).toBe("acb");
    expect(ids(sortHomeItems(items, "expenses"))).toBe("cba");
    expect(ids(sortHomeItems(items, "name"))).toBe("abc");
  });
  it("splits by who owes", () => {
    const s = sectionHomeItems(items);
    expect([ids(s.owed), ids(s.owe), ids(s.even)]).toEqual(["b", "a", "c"]);
  });
});
