export type SplitConfig =
  | { splitType: "equal" }
  | { splitType: "custom"; splits: { userId: string; amount: number }[] }
  | { splitType: "percent" | "shares"; splits: { userId: string; weight: number }[] };

export type SplitType = SplitConfig["splitType"];

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** `total` divided by weight, in whole cents; the last one takes the rest. */
export function divide(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0) return [];
  if (sum <= 0) return weights.map(() => 0);
  const parts = weights.slice(0, -1).map((w) => round2((total * w) / sum));
  return [...parts, round2(total - parts.reduce((a, b) => a + b, 0))];
}

/** Percentages for everyone the same that add up to 100. */
export function defaultPercents(n: number): number[] {
  if (n <= 0) return [];
  const each = Math.floor(10000 / n) / 100;
  return [...Array.from({ length: n - 1 }, () => each), round2(100 - each * (n - 1))];
}

/** Exact parts of an amount in one currency as parts of the same amount in another. */
export function convertParts(
  parts: readonly number[],
  total: number,
  convertedTotal: number,
): number[] {
  if (total <= 0) return parts.map(() => 0);
  const converted = parts.slice(0, -1).map((p) => round2((p * convertedTotal) / total));
  return parts.length === 0
    ? []
    : [...converted, round2(convertedTotal - converted.reduce((a, b) => a + b, 0))];
}

/** What each of `ids` pays of `total`. Exact amounts are returned as they are. */
export function shareAmounts(
  total: number,
  ids: readonly string[],
  config: SplitConfig | null,
): Map<string, number> {
  if (config?.splitType === "custom") {
    return new Map(config.splits.map((s) => [s.userId, s.amount]));
  }
  if (config && config.splitType !== "equal") {
    const parts = divide(total, config.splits.map((s) => s.weight));
    return new Map(config.splits.map((s, i) => [s.userId, parts[i]!]));
  }
  const parts = divide(total, ids.map(() => 1));
  return new Map(ids.map((id, i) => [id, parts[i]!]));
}

export function splitLabel(config: SplitConfig | null): string {
  switch (config?.splitType) {
    case "shares":
      return "By shares";
    case "percent":
      return "By percent";
    case "custom":
      return "Exact amounts";
    default:
      return "Equally";
  }
}
