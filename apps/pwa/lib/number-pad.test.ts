import { describe, expect, it } from "vitest";
import { fitAmount, pressKey } from "./number-pad";

const type = (keys: string, decimals = 2, start = "") =>
  keys
    .split("")
    .reduce((v, k) => pressKey(v, k === "<" ? "del" : k, decimals), start);

describe("pressKey", () => {
  it("types an amount", () => {
    expect(type("86.40")).toBe("86.40");
  });
  it("replaces a leading zero and adds one before a dot", () => {
    expect(type("05")).toBe("5");
    expect(type(".5")).toBe("0.5");
  });
  it("stops at the currency's decimals", () => {
    expect(type("1.239")).toBe("1.23");
    expect(type("1.5", 0)).toBe("15");
  });
  it("takes one dot", () => {
    expect(type("1..5.")).toBe("1.5");
  });
  it("deletes", () => {
    expect(type("12.3<<")).toBe("12");
    expect(type("<")).toBe("");
  });
  it("limits the size", () => {
    expect(type("1234567890123")).toBe("123456789");
  });
});

describe("fitAmount", () => {
  it("rounds to what the currency can hold", () => {
    expect(fitAmount("12.50", "JPY")).toBe("13");
    expect(fitAmount("12.", "JPY")).toBe("12");
    expect(fitAmount("0.2", "JPY")).toBe("");
  });
  it("leaves a fitting amount as typed", () => {
    expect(fitAmount("12.5", "EUR")).toBe("12.5");
    expect(fitAmount("12.", "EUR")).toBe("12.");
    expect(fitAmount("", "JPY")).toBe("");
  });
});
