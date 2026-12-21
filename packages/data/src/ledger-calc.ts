import { createHash } from "node:crypto";
import {
  getCurrency,
  involvesUser,
  resolveParticipantId,
  resolveUserId,
  type ParticipantRef,
} from "shared";

/**
 * Pure ledger maths and shaping for the sync tools (`get_tab_ledger`,
 * `get_changes`, `get_expense_breakdown`). No database access here: loaders
 * live in `ledger-sync.ts`. Money is carried as integer minor units (cents,
 * the scale of the stored `numeric(12,2)` columns) to avoid float drift.
 */

export type LedgerParticipant = ParticipantRef & {
  kind: string;
  /** Display name: the account's name for members, the typed name for placeholders. */
  name: string;
};

export type LedgerSplit = {
  participantId: string | null;
  userId: string | null;
  amount: string;
};

export type LedgerExpense = {
  id: string;
  tabId: string;
  paidById: string | null;
  paidByParticipantId: string | null;
  amount: string;
  description: string;
  splitType: string;
  expenseDate: Date;
  deletedAt: Date | null;
  /** Set by loaders that need it (REST detail, change ops). */
  createdAt?: Date;
  splits: LedgerSplit[];
};

export type LedgerSettlement = {
  id: string;
  tabId: string;
  fromUserId: string | null;
  toUserId: string | null;
  fromParticipantId: string | null;
  toParticipantId: string | null;
  amount: string;
  settlementDate: Date;
  createdAt?: Date;
};

export type PersonRef = { participantId: string | null; name: string; isMe: boolean };

export type ExpenseItem = {
  type: "expense";
  id: string;
  version: string;
  date: string;
  description: string;
  total: string;
  paidBy: PersonRef;
  myShare: string;
  splitType: string;
};

export type SettlementItem = {
  type: "settlement";
  id: string;
  version: string;
  date: string;
  amount: string;
  from: PersonRef;
  to: PersonRef;
};

export type LedgerItem = ExpenseItem | SettlementItem;

export const toCents = (amount: string | number): number => Math.round(Number(amount) * 100);

/** Decimal string in the currency's minor unit ("50.00", or "50" for JPY). */
export function formatMoney(cents: number, currency: string): string {
  const digits = getCurrency(currency)?.decimal_digits ?? 2;
  const value = Math.abs(cents) < 0.5 ? 0 : cents / 100;
  return value.toFixed(digits);
}

/** Calendar date (YYYY-MM-DD) of an instant in the viewer's timezone. */
export function calendarDate(d: Date, timeZone?: string | null): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export type LedgerContext = {
  me: string;
  currency: string;
  timeZone: string | null;
  participants: readonly LedgerParticipant[];
};

/** Who a participant id (or legacy user id) is, merges followed. The caller is "You". */
export function personRef(
  ctx: LedgerContext,
  participantId: string | null,
  userId: string | null,
): PersonRef {
  const finalId = participantId ? resolveParticipantId(ctx.participants, participantId) : null;
  const uid = resolveUserId(ctx.participants, participantId, userId);
  const isMe = uid === ctx.me;
  const found = finalId ? ctx.participants.find((p) => p.id === finalId) : undefined;
  return {
    participantId: finalId,
    name: isMe ? "You" : (found?.name ?? "Unknown"),
    isMe,
  };
}

/** The caller's total share of an expense, in cents (merged participants included). */
export function myShareCents(e: LedgerExpense, ctx: LedgerContext): number {
  let sum = 0;
  for (const s of e.splits) {
    if (resolveUserId(ctx.participants, s.participantId, s.userId) === ctx.me) {
      sum += toCents(s.amount);
    }
  }
  return sum;
}

export function expenseInvolvesMe(e: LedgerExpense, ctx: LedgerContext): boolean {
  return involvesUser({
    kind: "expense",
    userId: ctx.me,
    participants: ctx.participants,
    expense: { paidById: e.paidById, paidByParticipantId: e.paidByParticipantId },
    splits: e.splits,
  });
}

export function settlementInvolvesMe(s: LedgerSettlement, ctx: LedgerContext): boolean {
  return involvesUser({
    kind: "settlement",
    userId: ctx.me,
    participants: ctx.participants,
    settlement: s,
  });
}

/** Stable short hash of the fields that matter. Changes when, and only when, one of them does. */
export function versionHash(fields: readonly (string | number | null)[]): string {
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex").slice(0, 16);
}

export function expenseItem(e: LedgerExpense, ctx: LedgerContext): ExpenseItem {
  const date = calendarDate(e.expenseDate, ctx.timeZone);
  const total = formatMoney(toCents(e.amount), ctx.currency);
  const paidBy = personRef(ctx, e.paidByParticipantId, e.paidById);
  const myShare = formatMoney(myShareCents(e, ctx), ctx.currency);
  return {
    type: "expense",
    id: e.id,
    version: versionHash(["expense", date, e.description, total, paidBy.participantId, myShare, e.splitType]),
    date,
    description: e.description,
    total,
    paidBy,
    myShare,
    splitType: e.splitType,
  };
}

export function settlementItem(s: LedgerSettlement, ctx: LedgerContext): SettlementItem {
  const date = calendarDate(s.settlementDate, ctx.timeZone);
  const amount = formatMoney(toCents(s.amount), ctx.currency);
  const from = personRef(ctx, s.fromParticipantId, s.fromUserId);
  const to = personRef(ctx, s.toParticipantId, s.toUserId);
  return {
    type: "settlement",
    id: s.id,
    version: versionHash(["settlement", date, amount, from.participantId, to.participantId]),
    date,
    amount,
    from,
    to,
  };
}

/**
 * The caller's net position in cents: expenses they paid, minus their splits,
 * plus settlements they paid, minus settlements they received. Soft-deleted
 * expenses are skipped. With `before`, only events dated strictly before that
 * calendar date count (the `balanceAsOf` figure).
 */
export function computeBalanceCents(
  expenses: readonly LedgerExpense[],
  settlements: readonly LedgerSettlement[],
  ctx: LedgerContext,
  before?: string,
): number {
  let total = 0;
  for (const e of expenses) {
    if (e.deletedAt) continue;
    if (before !== undefined && calendarDate(e.expenseDate, ctx.timeZone) >= before) continue;
    if (resolveUserId(ctx.participants, e.paidByParticipantId, e.paidById) === ctx.me) {
      total += toCents(e.amount);
    }
    total -= myShareCents(e, ctx);
  }
  for (const s of settlements) {
    if (before !== undefined && calendarDate(s.settlementDate, ctx.timeZone) >= before) continue;
    const c = toCents(s.amount);
    if (resolveUserId(ctx.participants, s.fromParticipantId, s.fromUserId) === ctx.me) total += c;
    if (resolveUserId(ctx.participants, s.toParticipantId, s.toUserId) === ctx.me) total -= c;
  }
  return total;
}

/** Items dated from `from` to `to` inclusive (either may be omitted), involving the caller, oldest first. */
export function buildItems(
  expenses: readonly LedgerExpense[],
  settlements: readonly LedgerSettlement[],
  ctx: LedgerContext,
  from?: string,
  to?: string,
): LedgerItem[] {
  const inRange = (date: string) => (from === undefined || date >= from) && (to === undefined || date <= to);
  const items: LedgerItem[] = [];
  for (const e of expenses) {
    if (e.deletedAt || !expenseInvolvesMe(e, ctx)) continue;
    const item = expenseItem(e, ctx);
    if (inRange(item.date)) items.push(item);
  }
  for (const s of settlements) {
    if (!settlementInvolvesMe(s, ctx)) continue;
    const item = settlementItem(s, ctx);
    if (inRange(item.date)) items.push(item);
  }
  return items.sort(compareItems);
}

/** How one ledger item moves the caller's balance, in cents (what `balanceAsOf` + items must add up to). */
export function itemBalanceDeltaCents(item: LedgerItem): number {
  if (item.type === "expense") {
    return (item.paidBy.isMe ? toCents(item.total) : 0) - toCents(item.myShare);
  }
  return (item.from.isMe ? toCents(item.amount) : 0) - (item.to.isMe ? toCents(item.amount) : 0);
}

const TYPE_ORDER = { expense: 0, settlement: 1 } as const;
export function compareItems(a: LedgerItem, b: LedgerItem): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.type !== b.type) return TYPE_ORDER[a.type] - TYPE_ORDER[b.type];
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Opaque page cursor over (date, type, id). */
export function encodePageCursor(item: LedgerItem): string {
  return Buffer.from(JSON.stringify([item.date, item.type, item.id])).toString("base64url");
}

export function decodePageCursor(cursor: string): [string, "expense" | "settlement", string] | null {
  try {
    const v = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      Array.isArray(v) &&
      typeof v[0] === "string" &&
      (v[1] === "expense" || v[1] === "settlement") &&
      typeof v[2] === "string"
    ) {
      return [v[0], v[1], v[2]];
    }
  } catch {
    /* fall through */
  }
  return null;
}

export type ExpenseBreakdown = {
  description: string;
  date: string;
  total: string;
  currency: string;
  paidBy: { name: string; isMe: boolean };
  shares: Array<{ name: string; isMe: boolean; amount: string }>;
};

/** Per-person shares of an expense, one row per participant (merged participants combined). */
export function expenseBreakdown(e: LedgerExpense, ctx: LedgerContext): ExpenseBreakdown {
  const byParticipant = new Map<string, { ref: PersonRef; cents: number }>();
  for (const s of e.splits) {
    const ref = personRef(ctx, s.participantId, s.userId);
    const key = ref.participantId ?? `user:${s.userId ?? "?"}`;
    const row = byParticipant.get(key) ?? { ref, cents: 0 };
    row.cents += toCents(s.amount);
    byParticipant.set(key, row);
  }
  const payer = personRef(ctx, e.paidByParticipantId, e.paidById);
  return {
    description: e.description,
    date: calendarDate(e.expenseDate, ctx.timeZone),
    total: formatMoney(toCents(e.amount), ctx.currency),
    currency: ctx.currency,
    paidBy: { name: payer.name, isMe: payer.isMe },
    shares: [...byParticipant.values()].map((r) => ({
      name: r.ref.name,
      isMe: r.ref.isMe,
      amount: formatMoney(r.cents, ctx.currency),
    })),
  };
}
