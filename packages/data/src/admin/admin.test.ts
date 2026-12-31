import { describe, expect, it } from "vitest";
import { maskUrl } from "./apps.js";
import { usdRates } from "./growth.js";
import { classifyUserAgent, like, reviveTimestamps } from "./sql.js";

describe("usdRates", () => {
  it("prefers a direct rate, then goes through another currency", () => {
    const usd = usdRates([
      { base: "USD", rates: { EUR: 0.8 } },
      { base: "EUR", rates: { USD: 1.2, GBP: 0.5 } },
      { base: "CHF", rates: { EUR: 2 } },
    ]);
    expect(usd.get("EUR")).toBeCloseTo(1.25);
    expect(usd.get("GBP")).toBeCloseTo(2.5);
    expect(usd.get("CHF")).toBeCloseTo(2.5);
  });

  it("leaves out currencies it can't reach and broken rates", () => {
    const usd = usdRates([
      { base: "USD", rates: { EUR: 0 } },
      { base: "INR", rates: { NPR: 1.6 } },
    ]);
    expect([...usd]).toEqual([["USD", 1]]);
  });
});

it("hides the query and the end of a long webhook path", () => {
  expect(maskUrl("https://hooks.example.com/")).toBe("hooks.example.com");
  expect(maskUrl("https://hooks.example.com/in?token=secret")).toBe("hooks.example.com/in?…");
  expect(maskUrl("https://hooks.example.com/services/aaaaaaaaaaaaaaa/secret")).not.toContain("secret");
  expect(maskUrl("not a url")).toBe("unknown");
});

it("searches for % and _ as plain characters", () => {
  expect(like("50%_\\")).toBe("%50\\%\\_\\\\%");
});

it("reads stored timestamps as UTC and leaves other text alone", () => {
  expect(reviveTimestamps({ at: "2026-12-31 10:00:00.5", day: "2026-12-31" })).toEqual({
    at: new Date("2026-12-31T10:00:00.500Z"),
    day: "2026-12-31",
  });
});

it("tells iPhones from Macs, whose agents look alike", () => {
  expect(classifyUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)")).toBe("iOS");
  expect(classifyUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("macOS");
  expect(classifyUserAgent(null)).toBe("Unknown");
});
