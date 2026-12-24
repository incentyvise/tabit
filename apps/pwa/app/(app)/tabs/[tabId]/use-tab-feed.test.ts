import { describe, expect, test, vi } from "vitest";
import type { ExpenseListItem, Settlement } from "@/lib/domain-types";

vi.mock("@/lib/queries", () => ({}));

import { feedDays, mergeFeed } from "./use-tab-feed";

const expense = (id: string, date: string, createdAt = date) =>
  ({ id, expenseDate: date, createdAt }) as unknown as ExpenseListItem;
const payment = (id: string, date: string, createdAt = date) =>
  ({ id, settlementDate: date, createdAt }) as unknown as Settlement;
const ids = (list: ReturnType<typeof mergeFeed>) => list.map((e) => e.id);

describe("mergeFeed", () => {
  test("mixes payments in by date, newest first, without duplicates", () => {
    const a = expense("a", "2026-12-20T10:00:00Z");
    expect(
      ids(
        mergeFeed(
          [a, a, expense("b", "2026-12-10T10:00:00Z")],
          [payment("p", "2026-12-15T10:00:00Z")],
          false,
        ),
      ),
    ).toEqual(["a", "p", "b"]);
  });

  test("holds back payments older than the oldest loaded expense", () => {
    const expenses = [expense("a", "2026-12-20T10:00:00Z")];
    const settlements = [payment("p", "2026-12-15T10:00:00Z")];
    expect(ids(mergeFeed(expenses, settlements, true))).toEqual(["a"]);
    expect(ids(mergeFeed(expenses, settlements, false))).toEqual(["a", "p"]);
  });

  test("same moment: the one added last comes first", () => {
    const day = "2026-12-20T10:00:00Z";
    expect(
      ids(
        mergeFeed(
          [expense("a", day, "2026-12-20T11:00:00Z")],
          [payment("p", day, "2026-12-20T12:00:00Z")],
          false,
        ),
      ),
    ).toEqual(["p", "a"]);
  });
});

test("feedDays groups consecutive entries of a day", () => {
  const now = new Date(2026, 11, 25, 12);
  const at = (day: number) => new Date(2026, 11, day, 12, 30).toISOString();
  const days = feedDays(
    mergeFeed([expense("a", at(25)), expense("b", at(24)), expense("c", at(24))], [], false),
    now,
  );
  expect(days.map((d) => [d.label, d.entries.length])).toEqual([
    ["Today", 1],
    ["Yesterday", 2],
  ]);
});
