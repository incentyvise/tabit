import { describe, expect, test, vi } from "vitest";

vi.mock("db", () => ({}));

const { searchWords, wordAmount, wordPattern } = await import("./search.js");

describe("searchWords", () => {
  test("splits, lower-cases and drops the @ of a username", () => {
    expect(searchWords("  Taxi @Priya_N  64 ")).toEqual(["taxi", "priya_n", "64"]);
    expect(searchWords(" @ ")).toEqual([]);
  });

  test("keeps a pasted text short", () => {
    expect(searchWords("a ".repeat(50))).toHaveLength(8);
  });
});

describe("wordAmount", () => {
  test.each([
    ["64", "64", true],
    ["€64.50", "64.50", false],
    ["a$20", "20", true],
    ["64,50", "64.50", false],
    ["64.5€", "64.5", false],
    ["1,200", "1200", true],
    ["1,200.75", "1200.75", false],
  ])("%s", (word, value, whole) => {
    expect(wordAmount(word)).toEqual({ value, whole });
  });

  test.each(["taxi", "3b", "2026-12-24", "12.345.678", "€", ""])("not an amount: %s", (word) => {
    expect(wordAmount(word)).toBeNull();
  });
});

test("wordPattern escapes wildcards and matches either apostrophe", () => {
  expect(wordPattern("50%_a\\")).toBe("%50\\%\\_a\\\\%");
  expect(wordPattern("luigi's")).toBe(wordPattern("luigi’s"));
});
