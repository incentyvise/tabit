import { describe, expect, test } from "vitest";
import { describeChanges } from "./audit-text";

const nameOf = (id: string) => ({ a: "Maya", b: "Jonas" })[id] ?? null;
const text = (changes: Parameters<typeof describeChanges>[0], currency = "EUR") =>
  describeChanges(changes, { tabCurrency: "EUR", currency, nameOf });

describe("describeChanges", () => {
  test("says what an amount changed from and to", () => {
    expect(text({ amount: { from: 128, to: 148 } })).toEqual([
      "Changed the amount from €128.00 to €148.00",
    ]);
  });

  test("leaves out the original amount when it's the same thing", () => {
    expect(
      text({ amount: { from: 1, to: 2 }, originalAmount: { from: 1, to: 2 } }),
    ).toHaveLength(1);
    expect(text({ originalAmount: { from: 1, to: 2 } }, "USD")).toEqual([
      "Changed the original amount from USD 1.00 to USD 2.00",
    ]);
  });

  test("names people added to and taken out of the split", () => {
    expect(text({ participants: { from: ["a"], to: ["b"] } })).toEqual([
      "Added Jonas to the split",
      "Took Maya out of the split",
    ]);
    expect(text({ splits: { from: { a: 1 }, to: { a: 2 } } })).toEqual(["Changed the split"]);
    expect(text({ participants: { from: [], to: ["gone"] } })).toEqual(["Changed the split"]);
  });

  test("falls back when there's nothing to describe", () => {
    expect(text(null)).toEqual(["Edited this"]);
    expect(text({})).toEqual(["Edited this"]);
  });
});
