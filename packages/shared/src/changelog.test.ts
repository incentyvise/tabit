import { describe, expect, test } from "vitest";
import { CHANGELOG, isNewsTo } from "./changelog.js";

describe("CHANGELOG", () => {
  test("has one entry per day, newest first", () => {
    const dates = CHANGELOG.map((d) => d.date);
    expect(dates).toEqual([...new Set(dates)].sort().reverse());
    for (const date of dates) {
      expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
    }
  });

  test("has something on every day, and an id for each change only once", () => {
    for (const day of CHANGELOG) {
      expect(day.changes.length + (day.fixes?.length ?? 0)).toBeGreaterThan(0);
    }
    const ids = CHANGELOG.flatMap((d) => d.changes.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,60}$/);
  });
});

describe("isNewsTo", () => {
  const change = { id: "new", title: "New", text: "New.", date: "2026-03-03" };
  const news = (seenId: string | null, joinedAt = "2026-01-01T00:00:00Z") =>
    isNewsTo(change, { seenId, joinedAt });

  test("until it's the last one they saw", () => {
    expect(news(null)).toBe(true);
    expect(news("old")).toBe(true);
    expect(news("new")).toBe(false);
  });

  test("never for someone who joined that day or later", () => {
    expect(news(null, "2026-03-02T23:59:00Z")).toBe(true);
    expect(news(null, "2026-03-03T00:01:00Z")).toBe(false);
    expect(news(null, "2026-05-01T00:00:00Z")).toBe(false);
  });
});
