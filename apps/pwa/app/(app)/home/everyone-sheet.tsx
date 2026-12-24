import { Segmented } from "@/components/choice";
import { Face } from "@/components/face";
import { Row, SignedAmount } from "@/components/rows";
import { Sheet, type SheetControl } from "@/components/sheet";
import type { HomeTotals } from "@/lib/home-balances";

export type Side = "owed" | "owe";

/** Every person on both sides, biggest amount first. */
export function EveryoneSheet({
  sheet,
  side,
  onSideChange,
  totals,
}: {
  sheet: SheetControl;
  side: Side;
  onSideChange: (side: Side) => void;
  totals: HomeTotals;
}) {
  const { owed, owe, currency, approximate } = totals;
  return (
    <Sheet sheet={sheet} title="Everyone">
      <Segmented
        label="Direction"
        className="my-3 bg-card"
        value={side}
        onChange={onSideChange}
        options={[
          { value: "owed", label: `${owed.length} ${owed.length === 1 ? "owes" : "owe"} you` },
          { value: "owe", label: `You owe ${owe.length}` },
        ]}
      />
      {/* Same height for both sides, so the sheet doesn't jump. */}
      <div style={{ minHeight: Math.max(owed.length, owe.length) * 62 }}>
        {(side === "owed" ? owed : owe).map((p) => (
          <Row
            key={p.id}
            className="px-1"
            icon={<Face person={p} size={42} />}
            title={p.name}
            right={
              <SignedAmount
                amount={side === "owed" ? p.amount : -p.amount}
                currency={currency}
              />
            }
            to={`/tabs/${p.tabId}`}
          />
        ))}
        {(side === "owed" ? owed : owe).length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            {side === "owed" ? "Nobody owes you anything." : "You don’t owe anyone."}
          </p>
        )}
      </div>
      {approximate && (
        <p className="px-1 pt-3 text-sm text-muted-foreground">
          Converted to {currency} with today’s rates.
        </p>
      )}
    </Sheet>
  );
}
