import { describe, expect, test } from "vitest";
import { involvesUser, resolveUserId, type ParticipantRef } from "./involvement.js";

const participants: ParticipantRef[] = [
  { id: "p-me", userId: "u-me", mergedIntoParticipantId: null },
  { id: "p-sam", userId: "u-sam", mergedIntoParticipantId: null },
  { id: "p-ph", userId: null, mergedIntoParticipantId: null },
  { id: "p-old", userId: null, mergedIntoParticipantId: "p-me" },
  { id: "p-old2", userId: null, mergedIntoParticipantId: "p-old" },
];

const expense = (paidBy: string, splits: Array<[string, number]>) => ({
  kind: "expense" as const,
  userId: "u-me",
  participants,
  expense: { paidById: null, paidByParticipantId: paidBy },
  splits: splits.map(([participantId, amount]) => ({ participantId, userId: null, amount })),
});

describe("involvesUser: expenses", () => {
  test("payer is involved even with no split", () => {
    expect(involvesUser(expense("p-me", [["p-sam", 10]]))).toBe(true);
  });
  test("a split greater than zero is involved", () => {
    expect(involvesUser(expense("p-sam", [["p-me", 5], ["p-sam", 5]]))).toBe(true);
  });
  test("a zero split (and not the payer) is not involved", () => {
    expect(involvesUser(expense("p-sam", [["p-me", 0], ["p-sam", 10]]))).toBe(false);
    expect(involvesUser(expense("p-sam", [["p-me", "0.00" as unknown as number]]))).toBe(false);
  });
  test("someone else's expense is not involved", () => {
    expect(involvesUser(expense("p-sam", [["p-ph", 10]]))).toBe(false);
  });
  test("a placeholder merged into me (even through a chain) counts as me", () => {
    expect(involvesUser(expense("p-old", [["p-sam", 10]]))).toBe(true);
    expect(involvesUser(expense("p-sam", [["p-old2", 10]]))).toBe(true);
  });
  test("legacy rows with only user ids still resolve", () => {
    expect(
      involvesUser({
        kind: "expense",
        userId: "u-me",
        participants,
        expense: { paidById: "u-me", paidByParticipantId: null },
        splits: [],
      }),
    ).toBe(true);
    expect(
      involvesUser({
        kind: "expense",
        userId: "u-me",
        participants,
        expense: { paidById: "u-sam", paidByParticipantId: null },
        splits: [{ participantId: null, userId: "u-me", amount: "3.00" }],
      }),
    ).toBe(true);
  });
});

describe("involvesUser: settlements", () => {
  const s = (from: string, to: string) => ({
    kind: "settlement" as const,
    userId: "u-me",
    participants,
    settlement: { fromUserId: null, toUserId: null, fromParticipantId: from, toParticipantId: to },
  });
  test("from or to", () => {
    expect(involvesUser(s("p-me", "p-sam"))).toBe(true);
    expect(involvesUser(s("p-sam", "p-me"))).toBe(true);
  });
  test("between two other people", () => {
    expect(involvesUser(s("p-sam", "p-ph"))).toBe(false);
  });
  test("merged participants", () => {
    expect(involvesUser(s("p-old", "p-sam"))).toBe(true);
  });
});

test("resolveUserId follows merges and tolerates cycles", () => {
  expect(resolveUserId(participants, "p-old2")).toBe("u-me");
  const cyc: ParticipantRef[] = [
    { id: "a", userId: null, mergedIntoParticipantId: "b" },
    { id: "b", userId: null, mergedIntoParticipantId: "a" },
  ];
  expect(resolveUserId(cyc, "a")).toBeNull();
});
