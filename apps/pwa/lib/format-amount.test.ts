import { describe, expect, it } from "vitest";
import { formatCompactAmount } from "./format-amount";

describe("formatCompactAmount", () => {
  it("leaves small amounts alone", () => {
    expect(formatCompactAmount(950, "INR")).toBe("₹950.00");
  });
  it("shortens thousands to one decimal", () => {
    expect(formatCompactAmount(39_131.04, "INR")).toBe("₹39.1k");
    expect(formatCompactAmount(5_611.5, "INR")).toBe("₹5.6k");
    expect(formatCompactAmount(37_996, "INR")).toBe("₹38k");
    expect(formatCompactAmount(-1_135, "INR")).toBe("-₹1.1k");
  });
  it("switches to millions without reading 1000k", () => {
    expect(formatCompactAmount(999_960, "USD")).toBe("$1M");
    expect(formatCompactAmount(1_250_000, "USD")).toBe("$1.3M");
  });
});
