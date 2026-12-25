import { simplifyDebts } from "shared";

/** One person who owes the user (positive amount) or is owed by them (negative). */
export type TabDebt = {
  participantId: string;
  /** Null for a placeholder. */
  userId: string | null;
  name: string | null;
  username: string | null;
  amount: number;
};

type BalanceRow = {
  participantId: string;
  userId: string | null;
  displayName: string;
  amount: number;
  user: { name: string | null; username?: string | null };
};

/**
 * The user's own part of the simplified payments that clear a tab: the same
 * numbers "Settle up" suggests, so Home and the tab never disagree.
 */
export function debtsForUser(
  balances: BalanceRow[],
  userId: string,
  currency: string,
): TabDebt[] {
  const me = balances.find((b) => b.userId === userId);
  if (!me) return [];
  const byId = new Map(balances.map((b) => [b.participantId, b]));
  return simplifyDebts(balances, { currency }).transfers.flatMap((t) => {
    const owedToMe = t.toParticipantId === me.participantId;
    if (!owedToMe && t.fromParticipantId !== me.participantId) return [];
    const other = byId.get(owedToMe ? t.fromParticipantId : t.toParticipantId);
    if (!other) return [];
    return [
      {
        participantId: other.participantId,
        userId: other.userId,
        name: other.user.name ?? other.displayName,
        username: other.user.username ?? null,
        amount: owedToMe ? t.amount : -t.amount,
      },
    ];
  });
}
