import { describe, expect, test } from "vitest";
import { currencyForTimezone } from "./detect-locale";

describe("currencyForTimezone", () => {
  test.each([
    ["Asia/Kolkata", "INR"],
    ["Asia/Calcutta", "INR"],
    ["Europe/Berlin", "EUR"],
    ["Europe/London", "GBP"],
    ["Australia/Perth", "AUD"],
    ["America/Indiana/Knox", "USD"],
    ["America/Toronto", "CAD"],
    // Not offered in the picker, or unknown.
    ["Europe/Istanbul", "USD"],
    ["UTC", "USD"],
  ])("%s → %s", (zone, currency) => {
    expect(currencyForTimezone(zone)).toBe(currency);
  });
});
