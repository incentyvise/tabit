import { describe, expect, it } from "vitest";
import type { ActivityItem } from "@/lib/domain-types";
import { dayLabel, groupByDay } from "./activity-days";

const now = new Date(2026, 11, 24, 9);

describe("dayLabel", () => {
  it("goes by calendar day, not by hours", () => {
    expect(dayLabel(new Date(2026, 11, 24, 23), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 11, 23, 23), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 11, 19), now)).toBe("Sat 19 Dec");
    expect(dayLabel(new Date(2025, 11, 19), now)).toBe("Fri 19 Dec 2025");
  });
});

describe("groupByDay", () => {
  it("puts consecutive items of one day together", () => {
    const item = (day: number, hour: number) =>
      ({ type: "merge", createdAt: new Date(2026, 11, day, hour) }) as unknown as ActivityItem;
    const days = groupByDay([item(24, 8), item(24, 1), item(20, 5)], now);
    expect(days.map((d) => [d.label, d.items.length])).toEqual([
      ["Today", 2],
      ["Sun 20 Dec", 1],
    ]);
  });
});
