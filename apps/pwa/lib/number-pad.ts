import { getCurrency } from "shared";

const MAX_WHOLE_DIGITS = 9;

/**
 * The amount after a key press. Keeps it a number the currency can hold: one
 * dot, no more decimals than the currency has, no leading zeros.
 */
export function pressKey(value: string, key: string, decimals: number): string {
  if (key === "del") return value.slice(0, -1);
  if (key === ".") {
    if (decimals === 0 || value.includes(".")) return value;
    return `${value || "0"}.`;
  }
  if (!/^\d$/.test(key)) return value;
  const [whole = "", fraction] = value.split(".");
  if (fraction !== undefined) {
    return fraction.length >= decimals ? value : value + key;
  }
  if (whole === "0") return key;
  return whole.length >= MAX_WHOLE_DIGITS ? value : value + key;
}

export function currencyDecimals(currency?: string | null): number {
  return getCurrency(currency ?? "USD")?.decimal_digits ?? 2;
}
