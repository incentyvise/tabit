import type { ReactNode } from "react";
import { Face } from "@/components/face";
import { Link } from "@/lib/navigation";
import { formatAmount, formatCompactAmount } from "@/lib/format-amount";
import { splitFaces, type HomeTotals, type PersonTotal } from "@/lib/home-balances";
import { cn } from "@/lib/utils";

/** Fits under a face: no cents from 100, "5.6k" from 1,000. */
function shortAmount(amount: number, currency: string): string {
  if (amount >= 1000) return formatCompactAmount(amount, currency);
  if (amount >= 100) {
    return formatAmount(Math.round(amount), currency).replace(/[.,]00$/, "");
  }
  return formatAmount(amount, currency);
}

function totalSize(text: string): string {
  return text.length > 11 ? "text-[20px]" : text.length > 8 ? "text-[24px]" : "text-[30px]";
}

/**
 * Who owes you on the first panel, who you owe on the second. Faces are bigger
 * for bigger amounts; with five or more people the rest is one button.
 */
export function BalancePanels({
  header,
  totals,
  pending,
  onShowEveryone,
}: {
  header: ReactNode;
  totals: HomeTotals;
  /** Still waiting for exchange rates. */
  pending: boolean;
  onShowEveryone: (side: "owed" | "owe") => void;
}) {
  if (pending) {
    return (
      <Panel tone="neutral">
        {header}
        <TotalsSkeleton />
      </Panel>
    );
  }
  const { owed, owe } = totals;
  return (
    <div className="shrink-0">
      <Panel tone={owed.length > 0 ? "positive" : "brand"}>
        {header}
        {owed.length > 0 ? (
          <Side
            label="You’re owed"
            total={totals.owedTotal}
            people={owed}
            totals={totals}
            onMore={() => onShowEveryone("owed")}
          />
        ) : (
          <h2 className="py-2 font-display text-[28px] font-semibold leading-tight">
            {owe.length > 0 || totals.unconverted.length > 0
              ? "Nobody owes you right now"
              : "You’re all settled up"}
          </h2>
        )}
      </Panel>
      {owe.length > 0 && (
        <section className="mt-1.5 rounded-[32px] bg-negative-panel px-[18px] py-3.5">
          <Side
            label="You owe"
            total={totals.oweTotal}
            people={owe}
            totals={totals}
            owing
            onMore={() => onShowEveryone("owe")}
          />
        </section>
      )}
      {totals.unconverted.length > 0 && (
        <p className="px-5 pt-2.5 text-sm text-muted-foreground">
          Not counted above, no exchange rate:{" "}
          {totals.unconverted
            .flatMap(({ currency, owed: inn, owe: out }) => [
              ...(inn > 0 ? [`you’re owed ${formatAmount(inn, currency)}`] : []),
              ...(out > 0 ? [`you owe ${formatAmount(out, currency)}`] : []),
            ])
            .join(", ")}
        </p>
      )}
    </div>
  );
}

const PANEL_TONES = {
  brand: "bg-primary",
  positive: "bg-positive-panel",
  neutral: "bg-card",
};

/** Green only when someone owes you; neutral while that isn't known yet. */
export function Panel({
  children,
  tone = "brand",
}: {
  children: ReactNode;
  tone?: keyof typeof PANEL_TONES;
}) {
  return (
    <section className={cn("shrink-0 rounded-[32px] px-[18px] pb-4 pt-1", PANEL_TONES[tone])}>
      {children}
    </section>
  );
}

export function TotalsSkeleton() {
  return (
    <div aria-hidden className="h-[100px] animate-pulse py-6">
      <div className="h-4 w-24 rounded-full bg-white/20" />
      <div className="mt-3 h-7 w-32 rounded-full bg-white/20" />
    </div>
  );
}

function Side({
  label,
  total,
  people,
  totals,
  owing = false,
  onMore,
}: {
  label: string;
  total: number;
  people: PersonTotal[];
  totals: HomeTotals;
  owing?: boolean;
  onMore: () => void;
}) {
  const { currency } = totals;
  const { faces, rest } = splitFaces(people);
  const biggest = people[0]!.amount;
  const restTotal = rest.reduce((sum, p) => sum + p.amount, 0);
  const full = formatAmount(total, currency);
  // Big totals crowd the faces: "₹39.1k" from 10,000.
  const text = total >= 10_000 ? formatCompactAmount(total, currency) : full;
  const [min, range, row] = owing ? [36, 10, "h-12"] : [38, 10, "h-[54px]"];
  const sub = cn("text-[13px]", owing ? "text-negative-label" : "text-positive-label");

  return (
    <div className="flex items-end">
      <div className="min-w-[120px] shrink-0 self-center pr-2">
        <p className={owing ? "text-negative-label" : "text-positive-label"}>
          {label}
        </p>
        <h2
          className={cn(
            "font-display font-semibold leading-tight",
            owing ? "text-negative-text" : "text-positive-text",
            totalSize(text),
          )}
          title={text === full ? undefined : full}
        >
          <span aria-hidden={text !== full}>{text}</span>
          {text !== full && <span className="sr-only">{full}</span>}
        </h2>
      </div>
      <div className="-mr-1.5 grid min-w-0 flex-1 grid-cols-4">
        {faces.map((p) => (
          <Link
            key={p.id}
            to={`/tabs/${p.tabId}`}
            aria-label={
              owing
                ? `You owe ${p.name} ${formatAmount(p.amount, currency)}`
                : `${p.name} owes you ${formatAmount(p.amount, currency)}`
            }
            className="grid min-w-0 justify-items-center rounded-2xl leading-tight active:opacity-80 focus-visible:outline-2 focus-visible:outline-white"
          >
            <span className={cn("flex items-end", row)}>
              <Face
                person={p}
                size={Math.round(min + range * (p.amount / biggest))}
                className="ring-3 ring-white/18"
              />
            </span>
            <b className="mt-1.5 max-w-full truncate px-0.5 text-sm font-semibold">{p.name}</b>
            <span className={sub}>{shortAmount(p.amount, currency)}</span>
          </Link>
        ))}
        {rest.length > 0 && (
          <button
            type="button"
            onClick={onMore}
            aria-label={`${rest.length} more people, ${formatAmount(restTotal, currency)}`}
            className="grid min-w-0 justify-items-center rounded-2xl leading-tight active:opacity-80 focus-visible:outline-2 focus-visible:outline-white"
          >
            <span className={cn("flex items-end", row)}>
              <span
                className={cn(
                  "grid size-[46px] place-items-center rounded-full font-display text-lg font-semibold",
                  owing ? "bg-negative-label/16" : "bg-positive-label/16",
                )}
              >
                +{rest.length}
              </span>
            </span>
            <b className="mt-1.5 text-sm font-medium">More</b>
            <span className={sub}>{shortAmount(restTotal, currency)}</span>
          </button>
        )}
      </div>
    </div>
  );
}
