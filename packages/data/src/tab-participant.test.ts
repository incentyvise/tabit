import { describe, expect, test, vi } from "vitest";

vi.mock("db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("db")>()),
  db: {},
}));

const { combineSplitLines } = await import("./tab-participant.js");

describe("combineSplitLines", () => {
  test("adds the merged placeholder's share to the member's own line", () => {
    expect(
      combineSplitLines(
        [
          { userId: "u-sam", weight: 30 },
          { userId: "u-me", weight: 50 },
          { userId: "pid-sam", weight: 20 },
        ],
        "pid-sam",
        "u-sam",
      ),
    ).toEqual([
      { userId: "u-sam", weight: 50 },
      { userId: "u-me", weight: 50 },
    ]);
  });

  test("leaves one line per person alone", () => {
    expect(
      combineSplitLines(
        [
          { userId: "pid-sam", amount: 10.1 },
          { userId: "u-me", amount: 5 },
        ],
        "pid-sam",
        "u-sam",
      ),
    ).toEqual([
      { userId: "u-sam", amount: 10.1 },
      { userId: "u-me", amount: 5 },
    ]);
  });
});
