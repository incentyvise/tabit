import { describe, expect, test } from "vitest";
import {
  announcedChanges,
  announcementCopy,
  CHANGELOG,
  unseenChange,
  type ChangelogDay,
} from "./changelog.js";

const change = (id: string, announce?: string) => ({ id, title: id, text: id, announce });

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

describe("unseenChange", () => {
  const days: ChangelogDay[] = [
    { date: "2026-03-04", changes: [], fixes: ["A fix"] },
    { date: "2026-03-03", changes: [change("small"), change("new", "new thing")] },
    { date: "2026-02-01", changes: [change("old", "old thing")] },
  ];
  const seen = (seenId: string | null, joinedAt = "2026-01-01T00:00:00Z") =>
    unseenChange({ seenId, joinedAt }, days)?.id ?? null;

  test("is the newest announced change until it's seen", () => {
    expect(seen(null)).toBe("new");
    expect(seen("old")).toBe("new");
    expect(seen("new")).toBeNull();
  });

  test("is nothing when a newer version was seen on another device", () => {
    expect(seen("from-the-future")).toBeNull();
  });

  test("is nothing for someone who joined that day or later", () => {
    expect(seen(null, "2026-03-02T23:59:00Z")).toBe("new");
    expect(seen(null, "2026-03-03T00:01:00Z")).toBeNull();
    expect(seen(null, "2026-05-01T00:00:00Z")).toBeNull();
  });

  test("is nothing when nothing was announced", () => {
    expect(unseenChange({ seenId: null, joinedAt: "2026-01-01" }, days.slice(0, 1))).toBeNull();
  });
});

describe("announcementCopy", () => {
  test("is the feature and the first sentence", () => {
    expect(
      announcementCopy({ announce: "profile pictures", text: "Swap your face. It shows up everywhere." }),
    ).toEqual({ title: "New in Tab: profile pictures", body: "Swap your face." });
  });

  test("fits on a lock screen for every announced change", () => {
    for (const change of announcedChanges()) {
      const { title, body } = announcementCopy(change);
      expect(title.length).toBeLessThanOrEqual(45);
      expect(body.length).toBeLessThanOrEqual(110);
    }
  });
});
