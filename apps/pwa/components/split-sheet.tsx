import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { getCurrency } from "shared";
import { Segmented } from "@/components/choice";
import { Face, type Person } from "@/components/face";
import { ScreenFooter } from "@/components/screen";
import { PageSheet, useOpenCount, type SheetControl } from "@/components/sheet";
import { Stepper } from "@/components/stepper";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatAmount } from "@/lib/format-amount";
import {
  defaultPercents,
  divide,
  round2,
  type SplitConfig,
  type SplitType,
} from "@/lib/split";
import { cn } from "@/lib/utils";

export type SplitPerson = {
  participantId: string;
  userId: string | null;
  name: string;
  person: Person;
};

/** The id a split line goes by. */
export const splitId = (p: { participantId: string; userId: string | null }) =>
  p.userId ?? p.participantId;

const TYPES: Array<{ value: SplitType; label: string }> = [
  { value: "equal", label: "Equal" },
  { value: "shares", label: "Shares" },
  { value: "percent", label: "Percent" },
  { value: "custom", label: "Exact" },
];

type SplitSheetProps = {
  sheet: SheetControl;
  people: readonly SplitPerson[];
  /** Participant ids. */
  included: readonly string[];
  config: SplitConfig | null;
  /** In the expense's currency; null when no amount is typed yet. */
  total: number | null;
  currency: string;
  subtitle?: string;
  onDone: (included: string[], config: SplitConfig | null) => void;
};

/** Who shares the cost and how, in four ways. */
export function SplitSheet(props: SplitSheetProps) {
  return <SplitPage key={useOpenCount(props.sheet.open)} {...props} />;
}

function SplitPage({
  sheet,
  people,
  included,
  config,
  total,
  currency,
  subtitle,
  onDone,
}: SplitSheetProps) {
  const [type, setType] = useState<SplitType>(config?.splitType ?? "equal");
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(included));
  const [shares, setShares] = useState<Record<string, number>>(() =>
    config?.splitType === "shares"
      ? Object.fromEntries(config.splits.map((s) => [s.userId, s.weight]))
      : {},
  );
  /** Null until typed in, so it keeps following who is included. */
  const [percents, setPercents] = useState<Record<string, string> | null>(() =>
    config?.splitType === "percent"
      ? Object.fromEntries(config.splits.map((s) => [s.userId, String(s.weight)]))
      : null,
  );
  const [exact, setExact] = useState<Record<string, string>>(() =>
    config?.splitType === "custom"
      ? Object.fromEntries(config.splits.map((s) => [s.userId, String(s.amount)]))
      : {},
  );

  // Choosing Percent or Exact leads straight to the first number.
  const listRef = useRef<HTMLUListElement>(null);
  const justChosen = useRef(false);
  useLayoutEffect(() => {
    if (!justChosen.current) return;
    justChosen.current = false;
    if (type === "percent" || (type === "custom" && total !== null)) {
      listRef.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    }
  }, [type, total]);

  const active = useMemo(() => people.filter((p) => ids.has(p.participantId)), [people, ids]);
  const equalPercents = defaultPercents(active.length);
  const percentText = (id: string) =>
    percents ? (percents[id] ?? "") : String(equalPercents[active.findIndex((p) => splitId(p) === id)] ?? "");
  const num = (text: string | undefined) => {
    const n = Number.parseFloat(text ?? "");
    return Number.isFinite(n) ? n : 0;
  };

  const weights = active.map((p) => {
    const id = splitId(p);
    if (type === "shares") return shares[id] ?? 1;
    if (type === "percent") return num(percentText(id));
    if (type === "custom") return num(exact[id]);
    return 1;
  });
  const sum = round2(weights.reduce((a, b) => a + b, 0));
  const target = type === "percent" ? 100 : type === "custom" ? total : null;
  const left = target === null ? 0 : round2(target - sum);
  const missing = (type === "percent" || type === "custom") && weights.some((w) => w <= 0);
  const needsAmount = type === "custom" && total === null;
  const ok = active.length > 0 && !needsAmount && !missing && Math.abs(left) < 0.005;

  const amounts =
    total === null || (type === "percent" && !ok) ? null : type === "custom" ? null : divide(total, weights);
  const amountOf = (p: SplitPerson) => {
    const i = active.indexOf(p);
    return i < 0 ? undefined : amounts?.[i];
  };
  const measure = (n: number) => (type === "percent" ? `${round2(n)}%` : formatAmount(n, currency));

  const status = needsAmount
    ? "Enter the amount first, then split it exactly."
    : active.length === 0
      ? "Choose at least one person."
      : target === null
        ? `Split between ${active.length} ${active.length === 1 ? "person" : "people"}`
        : left > 0.004
          ? `${measure(left)} left to assign`
          : left < -0.004
            ? `${measure(-left)} too much`
            : missing
              ? "Leave out anyone who pays nothing: tap their face."
              : "All assigned";

  function done() {
    onDone(
      active.map((p) => p.participantId),
      type === "equal"
        ? null
        : type === "custom"
          ? { splitType: "custom", splits: active.map((p, i) => ({ userId: splitId(p), amount: weights[i]! })) }
          : { splitType: type, splits: active.map((p, i) => ({ userId: splitId(p), weight: weights[i]! })) },
    );
    sheet.close();
  }

  const symbol = getCurrency(currency)?.symbol ?? currency;

  return (
    <PageSheet
      sheet={sheet}
      title={total === null ? "Split" : `Split ${formatAmount(total, currency)}`}
      subtitle={subtitle}
      footer={
        <>
          <p
            role="status"
            className={cn(
              "px-5 pt-2.5 font-semibold",
              ok ? "text-positive-text" : "text-negative-text",
            )}
          >
            {status}
          </p>
          <ScreenFooter>
            <Button size="lg" disabled={!ok} onClick={done}>
              Done
            </Button>
          </ScreenFooter>
        </>
      }
    >
      <Segmented
        label="How to split"
        value={type}
        onChange={(next) => {
          justChosen.current = next !== type;
          setType(next);
        }}
        options={TYPES}
      />
      <ul ref={listRef} className="mt-2">
        {people.map((p) => {
          const id = splitId(p);
          const isIn = ids.has(p.participantId);
          const amount = amountOf(p);
          return (
            <li
              key={p.participantId}
              className="flex min-h-[72px] items-center gap-3 border-b border-border px-1 last:border-0"
            >
              <button
                type="button"
                aria-pressed={isIn}
                aria-label={`Include ${p.name}`}
                onClick={() =>
                  setIds((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(p.participantId)) next.add(p.participantId);
                    return next;
                  })
                }
                className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2 text-left focus-visible:outline-2 focus-visible:outline-link"
              >
                <Face
                  person={p.person}
                  size={46}
                  className={cn("transition-all", !isIn && "scale-90 opacity-35 grayscale")}
                />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {!isIn ? "Not included" : amount !== undefined ? formatAmount(amount, currency) : ""}
                  </span>
                </span>
              </button>
              {isIn && type === "shares" && (
                <Stepper
                  label={`Shares for ${p.name}`}
                  value={shares[id] ?? 1}
                  onChange={(n) => setShares((s) => ({ ...s, [id]: n }))}
                />
              )}
              {isIn && (type === "percent" || type === "custom") && (
                <span className="flex shrink-0 items-center gap-1.5 text-soft">
                  {type === "custom" && symbol}
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={`${type === "percent" ? "Percent" : "Amount"} for ${p.name}`}
                    placeholder="0"
                    className="h-[46px] w-24 rounded-[14px] px-3 text-right"
                    value={type === "percent" ? percentText(id) : (exact[id] ?? "")}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const text = e.target.value.replace(",", ".");
                      if (!/^\d*\.?\d{0,2}$/.test(text)) return;
                      if (type === "custom") setExact((x) => ({ ...x, [id]: text }));
                      else
                        setPercents((x) => ({
                          ...(x ??
                            Object.fromEntries(
                              active.map((a, i) => [splitId(a), String(equalPercents[i])]),
                            )),
                          [id]: text,
                        }));
                    }}
                  />
                  {type === "percent" && "%"}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </PageSheet>
  );
}
