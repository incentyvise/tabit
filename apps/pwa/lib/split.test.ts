import { expect, test } from "vitest";
import { convertParts, defaultPercents, divide, shareAmounts } from "./split";

const sum = (n: number[]) => Math.round(n.reduce((a, b) => a + b, 0) * 100) / 100;

test("parts add up to the total", () => {
  expect(divide(100, [1, 1, 1])).toEqual([33.33, 33.33, 33.34]);
  expect(divide(10, [2, 1])).toEqual([6.67, 3.33]);
  expect(divide(10, [])).toEqual([]);
  for (const n of [1, 3, 6, 7]) expect(sum(defaultPercents(n))).toBe(100);
});

test("exact amounts convert to the tab's currency and still add up", () => {
  expect(convertParts([40, 60], 100, 108.01)).toEqual([43.2, 64.81]);
  expect(convertParts([], 100, 108)).toEqual([]);
});

test("shares per person", () => {
  expect([...shareAmounts(30, ["a", "b"], null)]).toEqual([["a", 15], ["b", 15]]);
  const shares = { splitType: "shares" as const, splits: [{ userId: "a", weight: 2 }, { userId: "b", weight: 1 }] };
  expect(shareAmounts(30, ["a", "b"], shares).get("a")).toBe(20);
  const custom = { splitType: "custom" as const, splits: [{ userId: "a", amount: 7 }] };
  expect(shareAmounts(30, ["a"], custom).get("a")).toBe(7);
});
