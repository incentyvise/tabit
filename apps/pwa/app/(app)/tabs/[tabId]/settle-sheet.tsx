import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Face } from "@/components/face";
import { SectionTitle } from "@/components/screen";
import { Sheet, type SheetControl } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { formatAmount } from "@/lib/format-amount";
import { Link } from "@/lib/navigation";
import { balancesQuery, friendsQuery } from "@/lib/queries";
import type { DebtRow } from "@/lib/tab-debts";
import type { TabView } from "./use-tab";

type SheetProps = {
  sheet: SheetControl;
  view: TabView;
  mine: DebtRow[];
  others: DebtRow[];
};

const rowKey = (r: DebtRow) => `${r.from.participantId}>${r.to.participantId}`;

/** The payments that clear the tab, already worked out. */
export function SettleSheet({ sheet, ...props }: SheetProps) {
  return (
    <Sheet sheet={sheet} title="Settle up">
      <Payments {...props} />
    </Sheet>
  );
}

function Payments({ view, mine, others }: Omit<SheetProps, "sheet">) {
  const { tab, currency, userId } = view;
  const tabId = tab?.id ?? "";
  const { data: friends } = useQuery(friendsQuery());
  const queryClient = useQueryClient();
  const { dataUpdatedAt } = useQuery(balancesQuery(tabId));
  /**
   * Marked as paid while this is open; they'd vanish from the balances. `asOf` is
   * when the balances were from: until newer ones are in, they still have the debt.
   */
  const [paid, setPaid] = useState<Array<{ row: DebtRow; settlementId: string; asOf: number }>>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const isPaid = (r: DebtRow) =>
    paid.some((p) => p.asOf >= dataUpdatedAt && rowKey(p.row) === rowKey(r));
  const openMine = mine.filter((r) => !isPaid(r));
  const openOthers = others.filter((r) => !isPaid(r));
  const collect = sum(openMine.filter((r) => r.to.userId === userId));
  const pay = sum(openMine.filter((r) => r.from.userId === userId));

  async function markPaid(row: DebtRow) {
    setBusy(rowKey(row));
    const result = await api.settlements.record(tabId, {
      fromUserId: row.from.userId,
      toUserId: row.to.userId,
      fromParticipantId: row.from.participantId,
      toParticipantId: row.to.participantId,
      amount: row.amount,
      settlementDate: new Date().toISOString(),
    });
    setBusy(null);
    if (result.success) {
      const asOf = queryClient.getQueryState(balancesQuery(tabId).queryKey)?.dataUpdatedAt ?? 0;
      setPaid((p) => [...p, { row, settlementId: result.settlementId, asOf }]);
    } else {
      toast.error(result.error ?? "Couldn’t record the payment");
    }
  }

  async function undo(settlementId: string) {
    setBusy(settlementId);
    const result = await api.settlements.delete(tabId, settlementId);
    setBusy(null);
    if (result.success) setPaid((p) => p.filter((x) => x.settlementId !== settlementId));
    else toast.error(result.error ?? "Couldn’t undo it");
  }

  const name = (r: DebtRow, side: "from" | "to") =>
    view.mentioned(r[side].userId, { ...r[side].user, id: r[side].participantId });

  const line = (row: DebtRow, recorded?: string) => {
    const from = name(row, "from");
    const to = name(row, "to");
    const iPay = row.from.userId === userId;
    const paysMe = row.to.userId === userId;
    const friendTabId = paysMe && friends?.find((f) => f.friend.id === row.from.userId)?.id;
    const recordHref = `/tabs/${tabId}/settle/record?from=${row.from.participantId}&to=${row.to.participantId}`;
    return (
      <li key={recorded ?? rowKey(row)} className="border-b border-border py-3.5 last:border-0">
        <div className="flex items-center gap-3">
          <Face person={iPay ? to.person : from.person} size={46} />
          <b className="min-w-0 flex-1 text-[17px] font-semibold leading-snug">
            {iPay ? "You pay " : `${from.name} pays `}
            {paysMe ? "you" : to.name}
          </b>
          <span className="font-display text-[23px] font-semibold">
            {formatAmount(row.amount, currency)}
          </span>
        </div>
        {recorded ? (
          <div
            role="status"
            className="mt-3 flex min-h-12 items-center gap-2 rounded-full bg-positive-panel pl-5 pr-3 font-semibold text-[#8be0b6]"
          >
            <Check size={18} /> <span className="flex-1">Paid</span>
            <Button
              size="inline"
              variant="ghost"
              className="text-[#c4f0da]"
              disabled={busy === recorded}
              onClick={() => void undo(recorded)}
            >
              Undo
            </Button>
          </div>
        ) : (
          <div className="mt-3 flex gap-2.5 *:flex-1">
            {friendTabId ? (
              <PokeButton friendTabId={friendTabId} />
            ) : (
              <Button asChild variant="quiet">
                <Link to={recordHref}>Other amount</Link>
              </Button>
            )}
            <Button
              variant={iPay || paysMe ? "positive" : "quiet"}
              disabled={busy !== null}
              onClick={() => void markPaid(row)}
            >
              {iPay ? "I’ve paid" : "Mark as paid"}
            </Button>
          </div>
        )}
      </li>
    );
  };

  const count = openMine.length + openOthers.length;
  return (
    <>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {count === 0
          ? "All settled up."
          : [
              `${count} ${count === 1 ? "payment clears" : "payments clear"} this tab.`,
              collect > 0 && `${formatAmount(collect, currency)} left to collect.`,
              pay > 0 && `${formatAmount(pay, currency)} left for you to pay.`,
            ]
              .filter(Boolean)
              .join(" ")}
      </p>
      <ul>
        {paid.map((p) => line(p.row, p.settlementId))}
        {openMine.map((r) => line(r))}
      </ul>
      {openOthers.length > 0 && (
        <>
          <SectionTitle>Between the others</SectionTitle>
          <ul>{openOthers.map((r) => line(r))}</ul>
        </>
      )}
      <Button asChild variant="ghost" size="lg" className="mt-2 w-full">
        <Link to={`/tabs/${tabId}/settle/record`}>Record a different payment</Link>
      </Button>
    </>
  );
}

const sum = (rows: DebtRow[]) => rows.reduce((t, r) => t + r.amount, 0);

/** A nudge without words. Says so once it's sent; there's a daily limit. */
export function PokeButton({ friendTabId }: { friendTabId: string }) {
  const { poke, state } = usePoke(friendTabId);
  return (
    <Button variant="quiet" disabled={state !== "idle"} onClick={() => void poke()}>
      {state === "sent" ? "Poked!" : "Poke"}
    </Button>
  );
}

export function usePoke(friendTabId: string) {
  return usePokeWith(() => api.friends.poke(friendTabId));
}

/** Someone in any of your tabs, friend or not. */
export function usePokePerson(userId: string) {
  return usePokeWith(() => api.friends.pokePerson(userId));
}

function usePokeWith(send: () => Promise<{ success: boolean; error?: string }>) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  async function poke() {
    setState("sending");
    const result = await send();
    setState(result.success ? "sent" : "idle");
    if (!result.success) toast.error(result.error ?? "Couldn’t poke them");
    return result.success;
  }
  return { poke, state };
}
