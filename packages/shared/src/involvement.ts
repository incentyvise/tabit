/**
 * Who a ledger row concerns. One pure function, used by every read that
 * filters "expenses and settlements that involve me" (`get_tab_ledger`,
 * `get_changes`, `get_expense_breakdown`).
 *
 * A user is involved in an expense when they are its payer or have a split
 * with an amount greater than zero, and in a settlement when they are its
 * `from` or `to`. Participants are resolved through `mergedIntoParticipantId`,
 * so a placeholder that was merged into a member counts as that member.
 */

export type ParticipantRef = {
  id: string;
  userId: string | null;
  mergedIntoParticipantId: string | null;
};

export type ExpenseRef = {
  paidById: string | null;
  paidByParticipantId: string | null;
};

export type SplitRef = {
  participantId: string | null;
  userId: string | null;
  amount: number | string;
};

export type SettlementRef = {
  fromUserId: string | null;
  toUserId: string | null;
  fromParticipantId: string | null;
  toParticipantId: string | null;
};

export type InvolvementInput =
  | {
      kind: "expense";
      userId: string;
      participants: readonly ParticipantRef[];
      expense: ExpenseRef;
      splits: readonly SplitRef[];
    }
  | {
      kind: "settlement";
      userId: string;
      participants: readonly ParticipantRef[];
      settlement: SettlementRef;
    };

/**
 * The user behind a participant id, following merges. Falls back to the
 * row's own `userId` when it has no participant id (legacy rows).
 */
export function resolveUserId(
  participants: readonly ParticipantRef[],
  participantId: string | null | undefined,
  fallbackUserId?: string | null,
): string | null {
  if (!participantId) return fallbackUserId ?? null;
  const byId = new Map(participants.map((p) => [p.id, p]));
  let cur = byId.get(participantId);
  const seen = new Set<string>();
  while (cur?.mergedIntoParticipantId && !seen.has(cur.id)) {
    seen.add(cur.id);
    const next = byId.get(cur.mergedIntoParticipantId);
    if (!next) break;
    cur = next;
  }
  if (!cur) return fallbackUserId ?? null;
  return cur.userId ?? null;
}

/** The final participant id after following merges (the id itself if not merged). */
export function resolveParticipantId(
  participants: readonly ParticipantRef[],
  participantId: string,
): string {
  const byId = new Map(participants.map((p) => [p.id, p]));
  let cur = byId.get(participantId);
  const seen = new Set<string>();
  while (cur?.mergedIntoParticipantId && !seen.has(cur.id)) {
    seen.add(cur.id);
    const next = byId.get(cur.mergedIntoParticipantId);
    if (!next) break;
    cur = next;
  }
  return cur?.id ?? participantId;
}

export function involvesUser(input: InvolvementInput): boolean {
  const { userId, participants } = input;
  if (input.kind === "settlement") {
    const s = input.settlement;
    return (
      resolveUserId(participants, s.fromParticipantId, s.fromUserId) === userId ||
      resolveUserId(participants, s.toParticipantId, s.toUserId) === userId
    );
  }
  const { expense, splits } = input;
  if (resolveUserId(participants, expense.paidByParticipantId, expense.paidById) === userId) {
    return true;
  }
  return splits.some(
    (s) =>
      Number(s.amount) > 0 &&
      resolveUserId(participants, s.participantId, s.userId) === userId,
  );
}
