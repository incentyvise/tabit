import { describe, expect, it } from "vitest";
import { z } from "zod";
import { dateInput, dateSearch, listSearch, pageInput, patchSearch, validate } from "./list-search";

describe("validate", () => {
  const read = validate(z.object({ ...listSearch, ...dateSearch }));

  it("drops values that make no sense instead of failing the page", () => {
    expect(read({ q: 42, page: -1, size: 9999, dir: "up", from: "yesterday" })).toEqual({ q: "42" });
  });
});

describe("patchSearch", () => {
  it("goes back to page one when a filter changes", () => {
    expect(patchSearch({ q: "rent", page: 3 } as { q?: string; page?: number }, { q: "food" })).toEqual({ q: "food" });
  });

  it("keeps the filters when only the page changes, and drops empty ones", () => {
    expect(patchSearch({ q: "rent", page: 3 } as { q?: string; page?: number }, { page: 4 })).toEqual({ q: "rent", page: 4 });
    expect(patchSearch({ q: "rent" } as { q?: string }, { q: "" })).toEqual({});
  });
});

it("turns a page into a limit and offset", () => {
  expect(pageInput({})).toEqual({ limit: 50, offset: 0 });
  expect(pageInput({ page: 3, size: 25 })).toEqual({ limit: 25, offset: 50 });
});

it("includes the whole last day of a range", () => {
  const { from, to } = dateInput({ from: "2026-12-31", to: "2026-12-31" });
  expect(from).toEqual(new Date(2026, 11, 31));
  expect(to).toEqual(new Date(2027, 0, 1));
});
