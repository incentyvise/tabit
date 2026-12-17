import { describe, expect, test } from "vitest";
import { spokenDateKey, type SpokenDate } from "./dates.js";

const none: SpokenDate = { daysAgo: null, weekday: null, day: null, month: null, year: null };

describe("spokenDateKey, on Thursday 17 December 2026", () => {
  test.each<[string, Partial<SpokenDate>, boolean, string | null]>([
    ["yesterday", { daysAgo: 1 }, false, "2026-12-16"],
    ["tomorrow", { daysAgo: -1 }, true, "2026-12-18"],
    ["last Friday", { weekday: "friday" }, false, "2026-12-11"],
    ["on Thursday", { weekday: "thursday" }, false, "2026-12-10"],
    ["next Friday", { weekday: "friday" }, true, "2026-12-18"],
    ["on the 3rd", { day: 3 }, false, "2026-12-03"],
    ["on the 17th", { day: 17 }, false, "2026-12-17"],
    ["on the 28th", { day: 28 }, false, "2026-11-28"],
    ["on the 31st", { day: 31 }, false, "2026-10-31"],
    ["by the 5th", { day: 5 }, true, "2027-01-05"],
    ["5 December", { day: 5, month: 12 }, false, "2026-12-05"],
    ["24 December", { day: 24, month: 12 }, false, "2025-12-24"],
    ["29 February", { day: 29, month: 2 }, false, "2024-02-29"],
    ["3 March 2024", { day: 3, month: 3, year: 2024 }, false, "2024-03-03"],
    ["30 February", { day: 30, month: 2 }, false, null],
    ["nothing", {}, false, null],
  ])("%s", (_text, d, future, expected) => {
    expect(spokenDateKey({ ...none, ...d }, "2026-12-17", future)).toBe(expected);
  });

  test("early January counts back into last year", () => {
    expect(spokenDateKey({ ...none, day: 28 }, "2027-01-04", false)).toBe("2026-12-28");
  });
});
