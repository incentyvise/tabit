import { simplifyDebts } from "shared";
import type { Balance } from "@/lib/domain-types";

export type DebtRow = { from: Balance; to: Balance; amount: number };

/**
 * Who pays whom so the fewest payments clear the tab: yours first (what you're
 * owed before what you owe), the biggest amounts first.
 */
export function debtRows(
  balances: readonly Balance[],
  currency: string,
  currentUserId: string,
): { mine: DebtRow[]; others: DebtRow[] } {
  const byId = new Map(balances.map((b) => [b.participantId, b]));
  const { transfers } = simplifyDebts(
    balances.map((b) => ({ participantId: b.participantId, amount: b.amount })),
    { currency },
  );
  const rows = transfers
    .flatMap((t) => {
      const from = byId.get(t.fromParticipantId);
      const to = byId.get(t.toParticipantId);
      return from && to ? [{ from, to, amount: t.amount }] : [];
    })
    .sort((a, b) => b.amount - a.amount);
  const isMe = (b: Balance) => b.userId === currentUserId;
  return {
    mine: [
      ...rows.filter((r) => isMe(r.to)),
      ...rows.filter((r) => isMe(r.from)),
    ],
    others: rows.filter((r) => !isMe(r.from) && !isMe(r.to)),
  };
}

/** What the tab owes you (positive) or you owe it (negative). */
export function myNet(balances: readonly Balance[], currentUserId: string): number {
  return balances.find((b) => b.userId === currentUserId)?.amount ?? 0;
}
