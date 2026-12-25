import { expect, test } from "vitest";
import { dateFromKey, dateKey, dayInZone, ordinal, scheduleLabel, startRepeat } from "./repeat";

test("today is the day in the user's own time zone", () => {
  const now = new Date("2026-12-24T23:30:00Z");
  expect(dayInZone(now, "Pacific/Auckland")).toBe("2026-12-25");
  expect(dayInZone(now, "America/Los_Angeles")).toBe("2026-12-24");
  expect(dayInZone(now, "Not/AZone")).toBe(dateKey(now));
  expect(dateKey(dateFromKey("2026-03-01"))).toBe("2026-03-01");
});

test("labels", () => {
  expect([1, 2, 3, 11, 12, 13, 21, 22, 31].map(ordinal)).toEqual([
    "1st", "2nd", "3rd", "11th", "12th", "13th", "21st", "22nd", "31st",
  ]);
  expect(scheduleLabel({ type: "monthly_nth", dayOfMonth: 24 })).toBe("Monthly on the 24th");
  expect(scheduleLabel({ type: "interval_days", intervalDays: 14, anchorDate: "2026-12-24" })).toBe("Every 14 days");
  expect(scheduleLabel({ type: "weekly", weekdays: [4, 1] })).toBe("Weekly on Mon and Thu");
});

test("a repeat starts on the day of its expense", () => {
  const every2 = { type: "interval_days" as const, intervalDays: 2, anchorDate: "" };
  expect(startRepeat({ schedule: every2, maxCount: 3 }, "2026-12-24")).toEqual({
    schedule: { ...every2, anchorDate: "2026-12-24" },
    startsOn: "2026-12-24",
    maxCount: 3,
  });
  expect(
    startRepeat({ schedule: { ...every2, anchorDate: "2026-12-30" } }, "2026-12-24").schedule,
  ).toMatchObject({ anchorDate: "2026-12-30" });
});
