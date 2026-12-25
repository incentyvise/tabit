import {
  formatAmount as sharedFormatAmount,
  formatAmountWithCurrencyCode as sharedFormatAmountWithCurrencyCode,
  getCurrency,
  CURRENCIES,
} from "shared";

export function formatAmount(
  n: number,
  currencyCode?: string | null,
): string {
  return sharedFormatAmount(n, currencyCode ?? "USD");
}

export function formatAmountWithCurrencyCode(
  n: number,
  currencyCode?: string | null,
): string {
  return sharedFormatAmountWithCurrencyCode(n, currencyCode ?? "USD");
}

/** Short display: ₹950, ₹5.6k, ₹39.1k, ₹1.2M. Whole thousands drop the ".0". */
export function formatCompactAmount(
  n: number,
  currencyCode?: string | null,
): string {
  const abs = Math.abs(n);
  if (abs < 1000) {
    return formatAmount(n, currencyCode);
  }

  const currency = getCurrency(currencyCode ?? "USD") ?? CURRENCIES.USD;
  const sign = n < 0 ? "-" : "";
  // Round first so 999,960 reads ₹1M, not ₹1000k.
  const inK = Math.round(abs / 100) / 10;
  const [value, unit] = inK >= 1000 ? [Math.round(inK / 100) / 10, "M"] : [inK, "k"];
  const compact = value.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return `${sign}${currency.symbol}${compact}${unit}`;
}
