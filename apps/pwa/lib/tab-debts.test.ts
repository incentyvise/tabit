import { describe, expect, test } from "vitest";
import type { Balance } from "@/lib/domain-types";
import { debtRows, myNet } from "./tab-debts";

const balance = (id: string, amount: number): Balance => ({
  participantId: `p-${id}`,
  userId: id,
  kind: "member",
  displayName: id,
  amount,
  user: { id, email: "", name: id },
});

const flat = (rows: ReturnType<typeof debtRows>["mine"]) =>
  rows.map((r) => [r.from.userId, r.to.userId, r.amount]);

describe("debtRows", () => {
  test("keeps yours apart from the others', biggest first", () => {
    const { mine, others } = debtRows(
      [balance("me", 30), balance("a", -10), balance("b", -20)],
      "EUR",
      "me",
    );
    expect(flat(mine)).toEqual([
      ["b", "me", 20],
      ["a", "me", 10],
    ]);
    expect(others).toEqual([]);
  });

  test("shows debts you have no part in separately", () => {
    const { mine, others } = debtRows(
      [balance("me", 0), balance("a", -12), balance("b", 12)],
      "EUR",
      "me",
    );
    expect(mine).toEqual([]);
    expect(flat(others)).toEqual([["a", "b", 12]]);
  });
});

test("myNet is zero for someone not in the list", () => {
  expect(myNet([balance("a", 5)], "me")).toBe(0);
  expect(myNet([balance("me", -5)], "me")).toBe(-5);
});
