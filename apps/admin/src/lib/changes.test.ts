import { describe, expect, it } from "vitest";
import { readChanges } from "./changes";

const people = { u1: "Alex", p1: "Alex", u2: "Sam", p2: "Sam" };

describe("readChanges", () => {
  it("writes amounts in the tab's currency and ids as names", () => {
    expect(
      readChanges({ amount: { from: 10, to: 12.5 }, splits: { from: { p1: 10 }, to: { p1: 6, p2: 6.5 } } }, people, "EUR"),
    ).toEqual([
      { field: "Total", from: "€10.00", to: "€12.50" },
      { field: "Shares", from: "Alex €10.00", to: "Alex €6.00, Sam €6.50" },
    ]);
  });

  it("says a new payer once, though it is stored twice", () => {
    expect(
      readChanges({ paidById: { from: "u1", to: "u2" }, paidByParticipantId: { from: "p1", to: "p2" } }, people),
    ).toEqual([{ field: "Paid by", from: "Alex", to: "Sam" }]);
  });

  it("keeps ids it doesn't know and names empty values", () => {
    expect(readChanges({ toUserId: { from: null, to: "gone" } }, people)).toEqual([
      { field: "To", from: "None", to: "gone" },
    ]);
  });

  it("leaves other shapes to the caller", () => {
    for (const other of [null, "text", [], {}, { amount: 5 }]) expect(readChanges(other, people)).toBeNull();
  });
});
