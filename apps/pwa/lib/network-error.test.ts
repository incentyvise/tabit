import { describe, expect, it } from "vitest";
import { isNetworkError } from "./network-error";

describe("isNetworkError", () => {
  it.each([
    "Failed to fetch",
    "Load failed",
    "NetworkError when attempting to fetch resource.",
    "The Internet connection appears to be offline.",
  ])("recognises %s", (message) => {
    expect(isNetworkError(new TypeError(message))).toBe(true);
  });

  it("leaves bugs and server errors alone", () => {
    expect(isNetworkError(new TypeError("x is not a function"))).toBe(false);
    expect(isNetworkError(new Error("Failed to fetch rates"))).toBe(false);
  });
});
