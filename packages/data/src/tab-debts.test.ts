import { describe, expect, it } from "vitest";
import { debtsForUser } from "./tab-debts.js";

const row = (id: string, amount: number, placeholder = false) => ({
  participantId: `p-${id}`,
  userId: placeholder ? null : id,
  displayName: id,
  amount,
  user: { name: placeholder ? null : id, username: null },
});

describe("debtsForUser", () => {
  it("lists everyone who owes the user", () => {
    const debts = debtsForUser(
      [row("me", 30), row("a", -20), row("b", -10, true)],
      "me",
      "EUR",
    );
    expect(debts).toEqual([
      { participantId: "p-a", userId: "a", name: "a", username: null, amount: 20 },
      { participantId: "p-b", userId: null, name: "b", username: null, amount: 10 },
    ]);
  });

  it("is negative for people the user owes, and skips other people's debts", () => {
    const debts = debtsForUser(
      [row("me", -5), row("a", 25), row("b", -20)],
      "me",
      "EUR",
    );
    expect(debts.map((d) => [d.userId, d.amount])).toEqual([["a", -5]]);
  });

  it("is empty when the user is settled", () => {
    expect(debtsForUser([row("a", 5), row("b", -5)], "me", "EUR")).toEqual([]);
  });
});
