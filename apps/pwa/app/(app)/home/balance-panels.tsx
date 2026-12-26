import type { ReactNode } from "react";
import { Face } from "@/components/face";
import { formatAmount, formatCompactAmount } from "@/lib/format-amount";
import { splitFaces, type HomeTotals, type PersonTotal } from "@/lib/home-balances";
import { cn } from "@/lib/utils";

/**
 * What you're owed and what you owe, side by side; one card fills the row when
 * the other side is empty. Tapping a card lists everyone on that side.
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
      <PlainHeader header={header}>
        <TotalsSkeleton />
      </PlainHeader>
    );
  }
  const { owed, owe, currency } = totals;
  return (
    <PlainHeader header={header}>
      {owed.length > 0 || owe.length > 0 ? (
        <div className="flex gap-1.5 px-2">
          {owed.length > 0 && (
            <SideCard
              label="You’re owed"
              total={totals.owedTotal}
              people={owed}
              currency={currency}
              onClick={() => onShowEveryone("owed")}
            />
          )}
          {owe.length > 0 && (
            <SideCard
              label="You owe"
              total={totals.oweTotal}
              people={owe}
              currency={currency}
              owing
              onClick={() => onShowEveryone("owe")}
            />
          )}
        </div>
      ) : (
        <h2 className="px-[18px] py-1 font-display text-2xl font-semibold leading-tight">
          {totals.unconverted.length > 0
            ? "Nobody owes you right now"
            : "You’re all settled up"}
        </h2>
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
    </PlainHeader>
  );
}

/** The logo row straight on the page, with the totals under it. */
export function PlainHeader({
  header,
  children,
}: {
  header: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="shrink-0">
      <div className="px-[18px] pt-1">{header}</div>
      {children}
    </div>
  );
}

/** The big coloured panel of the first day, before there is anything to add up. */
export function Panel({ children }: { children: ReactNode }) {
  return (
    <section className="shrink-0 rounded-[32px] bg-primary px-[18px] pb-4 pt-1">
      {children}
    </section>
  );
}

/** As high as the cards, so the list doesn't move when they arrive. */
export function TotalsSkeleton() {
  return (
    <div aria-hidden className="flex animate-pulse gap-1.5 px-2">
      {[0, 1].map((i) => (
        <div key={i} className="h-[86px] flex-1 rounded-3xl bg-card px-3.5 py-3">
          <div className="mt-1.5 h-4 w-20 rounded-full bg-white/10" />
          <div className="mt-3 h-6 w-24 rounded-full bg-white/10" />
        </div>
      ))}
    </div>
  );
}

function SideCard({
  label,
  total,
  people,
  currency,
  owing = false,
  onClick,
}: {
  label: string;
  total: number;
  people: PersonTotal[];
  currency: string;
  owing?: boolean;
  onClick: () => void;
}) {
  const { faces, rest } = splitFaces(people);
  const full = formatAmount(total, currency);
  // Half a phone's width: "₹39.1k" from 10,000.
  const text = total >= 10_000 ? formatCompactAmount(total, currency) : full;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label} ${full}, ${people.length} ${people.length === 1 ? "person" : "people"}`}
      title={text === full ? undefined : full}
      className={cn(
        "h-[86px] min-w-0 flex-1 rounded-3xl px-3.5 py-3 text-left active:opacity-80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white",
        owing ? "bg-negative-panel" : "bg-positive-panel",
      )}
    >
      <span
        className={cn(
          "flex h-7 items-center justify-between gap-1 text-sm",
          owing ? "text-negative-label" : "text-positive-label",
        )}
      >
        <span className="whitespace-nowrap">{label}</span>
        {/* No room next to "You’re owed" on the smallest phones. */}
        <span className="flex shrink-0 items-center max-[349px]:hidden">
          {faces.map((p, i) => (
            <Face
              key={p.id}
              person={p}
              size={22}
              className={cn(
                "ring-2",
                owing ? "ring-negative-panel" : "ring-positive-panel",
                i > 0 && "-ml-2.5",
              )}
            />
          ))}
          {rest.length > 0 && (
            <span className="ml-1 text-xs font-semibold">+{rest.length}</span>
          )}
        </span>
      </span>
      <span
        className={cn(
          "mt-1 block truncate font-display font-semibold leading-tight",
          owing ? "text-negative-text" : "text-positive-text",
          text.length > 10 ? "text-[19px]" : "text-[25px]",
        )}
      >
        {text}
      </span>
    </button>
  );
}
