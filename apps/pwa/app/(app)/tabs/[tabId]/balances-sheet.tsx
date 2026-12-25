import { Face } from "@/components/face";
import { RowsSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { SectionTitle } from "@/components/screen";
import { Sheet, type SheetControl } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { formatAmount } from "@/lib/format-amount";
import { Link } from "@/lib/navigation";
import type { DebtRow } from "@/lib/tab-debts";
import { cn } from "@/lib/utils";
import type { TabView } from "./use-tab";

/** Who owes whom in this tab: yours first, the others' underneath. */
export function BalancesSheet({
  sheet,
  view,
  mine,
  others,
  state,
  onRetry,
  onSettle,
}: {
  sheet: SheetControl;
  view: TabView;
  mine: DebtRow[];
  others: DebtRow[];
  state: "ready" | "loading" | "missing";
  onRetry: () => void;
  onSettle: () => void;
}) {
  const { currency, tab, userId } = view;
  if (state !== "ready") {
    return (
      <Sheet sheet={sheet} title="Balances">
        {state === "loading" ? (
          <RowsSkeleton />
        ) : (
          <QueryErrorCard title="We couldn’t load the balances" onRetry={onRetry} />
        )}
      </Sheet>
    );
  }
  const nothing = mine.length === 0 && others.length === 0;
  return (
    <Sheet sheet={sheet} title="Balances">
      {nothing ? (
        <p className="py-6 text-soft">Nobody owes anybody anything here.</p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Simplified, so the fewest payments clear the tab.
        </p>
      )}
      {mine.length > 0 && <DebtBars rows={mine} currency={currency} userId={userId} view={view} />}
      {others.length > 0 && (
        <>
          <SectionTitle>Between the others</SectionTitle>
          <DebtBars rows={others} currency={currency} userId={userId} view={view} />
        </>
      )}
      <div className="mt-6 grid gap-2">
        {!nothing && (
          <Button size="lg" variant={mine[0]?.from.userId === userId ? "default" : "positive"} onClick={onSettle}>
            Settle up
          </Button>
        )}
        <Button asChild variant={nothing ? "quiet" : "ghost"} size="lg">
          <Link to={`/tabs/${tab?.id}/settle/record`}>Record a {nothing ? "" : "different "}payment</Link>
        </Button>
      </div>
    </Sheet>
  );
}

function DebtBars({
  rows,
  currency,
  userId,
  view,
}: {
  rows: DebtRow[];
  currency: string;
  userId: string;
  view: TabView;
}) {
  const biggest = Math.max(...rows.map((r) => r.amount));
  return (
    <ul className="mt-4 grid gap-4">
      {rows.map((row) => {
        const from = view.mentioned(row.from.userId, { ...row.from.user, id: row.from.participantId });
        const to = view.mentioned(row.to.userId, { ...row.to.user, id: row.to.participantId });
        const iOwe = row.from.userId === userId;
        const owesMe = row.to.userId === userId;
        return (
          <li key={`${row.from.participantId}-${row.to.participantId}`} className="flex items-center gap-3">
            <Face person={iOwe ? to.person : from.person} size={40} />
            <span className="min-w-0 flex-1">
              <b className="block truncate font-semibold">
                {iOwe ? `You owe ${to.name}` : `${from.name} owes ${owesMe ? "you" : to.name}`}
              </b>
              <span className="mt-1.5 block" aria-hidden>
                <span
                  className={cn(
                    "block h-[7px] rounded-full",
                    owesMe ? "bg-positive-text" : iOwe ? "bg-negative-text" : "bg-[#6b7180]",
                  )}
                  style={{ width: `${Math.max(4, (row.amount / biggest) * 100)}%` }}
                />
              </span>
            </span>
            <span className="text-lg font-semibold">{formatAmount(row.amount, currency)}</span>
          </li>
        );
      })}
    </ul>
  );
}
