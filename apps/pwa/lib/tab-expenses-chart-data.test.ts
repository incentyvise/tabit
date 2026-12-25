import { expect, test } from "vitest";
import { buildSpendingByPerson, buildTabExpensesChartData } from "./tab-expenses-chart-data";

const expense = (
  paidById: string | null,
  amount: number,
  splits: Array<[userId: string | null, amount: number]>,
  extra: { deletedAt?: string; expenseDate?: string } = {},
) => ({
  paidById,
  paidByParticipantId: paidById ? null : "p-guest",
  amount,
  expenseDate: "2026-12-10T12:00:00Z",
  deletedAt: null,
  splits: splits.map(([userId, a]) => ({
    userId,
    participantId: userId ? `p-${userId}` : "p-guest",
    amount: a,
  })),
  ...extra,
});
const now = new Date("2026-12-25T12:00:00Z");
const member = (id: string) => ({ id, name: id });
const participants = [{ id: "p-guest", displayName: "Guest", userId: null }];

test("adds up what everyone paid and their share, also for who paid nothing", () => {
  const expenses = [
    expense("me", 100, [["me", 40], ["sam", 60]]),
    expense("sam", 300, [["me", 100], ["sam", 100], [null, 100]]),
    expense("me", 999, [["me", 999]], { deletedAt: "2026-12-11T12:00:00Z" }),
    expense("me", 50, [["me", 50]], { expenseDate: "2026-10-01T12:00:00Z" }),
  ];
  const { payers } = buildTabExpensesChartData(expenses, "me", member, participants, "this-month", now);
  const people = buildSpendingByPerson(expenses, "me", member, participants, payers, "this-month", now);
  expect(people.map((p) => [p.id, p.paid, p.share])).toEqual([
    ["sam", 300, 160],
    ["me", 100, 140],
    ["p-guest", 0, 100],
  ]);
  expect(people[2]).toMatchObject({ label: "Guest", color: undefined });
  expect(people[0]!.color).toBe(payers.find((p) => p.label === "sam")!.color);
});

test("all-time months carry their year", () => {
  const { data } = buildTabExpensesChartData(
    [expense("me", 1, [["me", 1]], { expenseDate: "2025-12-10T12:00:00Z" }), expense("me", 1, [["me", 1]])],
    "me", member, participants, "all-time", now,
  );
  expect(data.map((d) => d.label)).toEqual(["Dec ’25", "Dec ’26"]);
});
