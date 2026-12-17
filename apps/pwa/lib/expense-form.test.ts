import { describe, expect, test } from "vitest";
import {
  buildExpenseCreateBody,
  buildExpenseUpdateBody,
  buildRecurringTemplate,
} from "./expense-form";
import { toEntryDate } from "./format-date";

const people = [
  { id: "p-me", userId: "u-me" },
  { id: "p-sam", userId: null },
];
const value = (expenseDate: Date) => ({
  amount: "30",
  currency: "USD",
  description: "Rent",
  expenseDate,
  participantIds: ["p-me", "p-sam"],
});

describe("expense dates", () => {
  test("a day picked in the calendar is saved as that day's midday", () => {
    const picked = value(new Date(2026, 11, 17));
    const noon = new Date(2026, 11, 17, 12).toISOString();
    expect(buildExpenseUpdateBody(picked, "p-me", null).expenseDate).toBe(noon);
    expect(buildExpenseCreateBody(picked, "p-me", null, people).expenseDate).toBe(noon);
  });

  test("editing something else keeps the exact time", () => {
    const at = new Date(2026, 11, 17, 21, 4, 5, 6);
    expect(buildExpenseUpdateBody(value(at), "p-me", null).expenseDate).toBe(at.toISOString());
  });

  test("a date saved without a time reads as that day in any timezone", () => {
    const d = toEntryDate("2026-12-17T00:00:00.000Z");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 17]);
  });
});

describe("buildRecurringTemplate", () => {
  test("keeps a placeholder as the payer", () => {
    const t = buildRecurringTemplate(value(new Date()), "p-sam", null, people);
    expect(t).toMatchObject({ paidByParticipantId: "p-sam", splitType: "equal" });
    expect(t).not.toHaveProperty("paidById");
    expect(t).not.toHaveProperty("expenseDate");
  });
});
