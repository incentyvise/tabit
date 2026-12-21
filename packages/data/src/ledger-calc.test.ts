import { describe, expect, test } from "vitest";
import {
  buildItems,
  computeBalanceCents,
  decodePageCursor,
  encodePageCursor,
  expenseBreakdown,
  expenseItem,
  formatMoney,
  type LedgerContext,
  type LedgerExpense,
  type LedgerParticipant,
  type LedgerSettlement,
} from "./ledger-calc.js";

const participants: LedgerParticipant[] = [
  { id: "p-me", userId: "u-me", kind: "member", mergedIntoParticipantId: null, name: "Parth" },
  { id: "p-sam", userId: "u-sam", kind: "member", mergedIntoParticipantId: null, name: "Sam" },
  { id: "p-gau", userId: "u-gau", kind: "member", mergedIntoParticipantId: null, name: "Gauri" },
  { id: "p-old", userId: null, kind: "placeholder", mergedIntoParticipantId: "p-sam", name: "Samir" },
];
const ctx: LedgerContext = { me: "u-me", currency: "INR", timeZone: "Asia/Kolkata", participants };

const exp = (
  id: string,
  date: string,
  paidBy: string,
  amount: string,
  splits: Array<[string, string]>,
  extra: Partial<LedgerExpense> = {},
): LedgerExpense => ({
  id, tabId: "t", paidById: null, paidByParticipantId: paidBy, amount, description: id,
  splitType: "custom", expenseDate: new Date(`${date}T12:00:00Z`), deletedAt: null,
  splits: splits.map(([participantId, a]) => ({ participantId, userId: null, amount: a })),
  ...extra,
});
const set = (id: string, date: string, from: string, to: string, amount: string): LedgerSettlement => ({
  id, tabId: "t", fromUserId: null, toUserId: null, fromParticipantId: from, toParticipantId: to,
  amount, settlementDate: new Date(`${date}T12:00:00Z`),
});

describe("computeBalanceCents", () => {
  const expenses = [
    exp("coffee", "2026-12-12", "p-me", "100.00", [["p-me", "50.00"], ["p-sam", "50.00"]]),
    exp("lunch", "2026-11-30", "p-sam", "60.00", [["p-me", "20.00"], ["p-sam", "20.00"], ["p-gau", "20.00"]]),
    exp("gone", "2026-12-02", "p-me", "999.00", [["p-me", "999.00"]], { deletedAt: new Date() }),
  ];
  const settlements = [
    set("pay", "2026-12-14", "p-sam", "p-me", "50.00"),
    set("others", "2026-12-14", "p-sam", "p-gau", "25.00"),
  ];

  test("expenses paid minus splits, settlements by direction, deleted skipped", () => {
    // coffee +100-50, lunch -20, sam pays me 50 => -50 => 30 - 50 = -20
    expect(computeBalanceCents(expenses, settlements, ctx)).toBe(-2000);
  });
  test("a settlement between other people never changes my balance", () => {
    expect(computeBalanceCents(expenses, [], ctx)).toBe(
      computeBalanceCents(expenses, [set("others", "2026-12-14", "p-sam", "p-gau", "25.00")], ctx),
    );
  });
  test("balanceAsOf counts only events dated strictly before `from`", () => {
    expect(computeBalanceCents(expenses, settlements, ctx, "2026-12-01")).toBe(-2000);
    expect(computeBalanceCents(expenses, settlements, ctx, "2026-11-30")).toBe(0);
    expect(computeBalanceCents(expenses, settlements, ctx, "2026-12-12")).toBe(-2000);
    expect(computeBalanceCents(expenses, settlements, ctx, "2026-12-13")).toBe(3000);
  });
  test("dates are calendar days in the viewer's timezone", () => {
    // 20:00Z on Dec 12 is already Dec 13 in Asia/Kolkata.
    const late = [exp("late", "2026-12-12", "p-me", "10.00", [["p-sam", "10.00"]], { expenseDate: new Date("2026-12-12T20:00:00Z") })];
    expect(computeBalanceCents(late, [], ctx, "2026-12-13")).toBe(0);
    expect(computeBalanceCents(late, [], { ...ctx, timeZone: "UTC" }, "2026-12-13")).toBe(1000);
  });
});

describe("items", () => {
  test("only involved, non-deleted, from the date, oldest first; payer with no share has myShare 0.00", () => {
    const items = buildItems(
      [
        exp("a", "2026-12-12", "p-me", "100.00", [["p-sam", "50.00"], ["p-gau", "50.00"]]),
        exp("b", "2026-12-10", "p-sam", "10.00", [["p-gau", "10.00"]]),
        exp("c", "2026-12-11", "p-sam", "10.00", [["p-me", "10.00"]], { deletedAt: new Date() }),
        exp("d", "2026-11-01", "p-me", "5.00", [["p-me", "5.00"]]),
      ],
      [set("s1", "2026-12-14", "p-gau", "p-sam", "5.00"), set("s2", "2026-12-14", "p-sam", "p-me", "5.00")],
      ctx,
      "2026-12-01",
    );
    expect(items.map((i) => i.id)).toEqual(["a", "s2"]);
    const a = items[0]!;
    expect(a.type === "expense" && a.myShare).toBe("0.00");
  });

  test("a merged placeholder's share belongs to the member it merged into", () => {
    const e = exp("m", "2026-12-12", "p-me", "90.00", [["p-me", "30.00"], ["p-sam", "30.00"], ["p-old", "30.00"]]);
    const b = expenseBreakdown(e, ctx);
    expect(b.shares).toEqual([
      { name: "You", isMe: true, amount: "30.00" },
      { name: "Sam", isMe: false, amount: "60.00" },
    ]);
    expect(b.shares.reduce((s, r) => s + Number(r.amount), 0)).toBe(90);
  });

  test("version is stable, ignores unrelated fields, and changes with relevant ones", () => {
    const base = exp("v", "2026-12-12", "p-me", "100.00", [["p-me", "50.00"], ["p-sam", "50.00"]]);
    const v = expenseItem(base, ctx).version;
    expect(expenseItem({ ...base }, ctx).version).toBe(v);
    // Someone else's share changing with mine unchanged is not a change for me.
    expect(
      expenseItem({ ...base, splits: [{ participantId: "p-me", userId: null, amount: "50.00" }, { participantId: "p-gau", userId: null, amount: "50.00" }] }, ctx).version,
    ).toBe(v);
    for (const change of [
      { description: "Tea" }, { amount: "101.00" }, { splitType: "equal" }, { paidByParticipantId: "p-sam" },
      { expenseDate: new Date("2026-12-13T12:00:00Z") },
      { splits: [{ participantId: "p-me", userId: null, amount: "40.00" }, { participantId: "p-sam", userId: null, amount: "60.00" }] },
    ] as Array<Partial<LedgerExpense>>) {
      expect(expenseItem({ ...base, ...change }, ctx).version).not.toBe(v);
    }
  });
});

test("formatMoney follows the currency's minor unit and never prints -0", () => {
  expect(formatMoney(5000, "INR")).toBe("50.00");
  expect(formatMoney(5000, "JPY")).toBe("50");
  expect(formatMoney(-0.2, "INR")).toBe("0.00");
  expect(formatMoney(-2000, "INR")).toBe("-20.00");
});

test("page cursors round-trip and reject garbage", () => {
  const item = { type: "expense", id: "x", date: "2026-12-12" } as never;
  expect(decodePageCursor(encodePageCursor(item))).toEqual(["2026-12-12", "expense", "x"]);
  expect(decodePageCursor("%%%")).toBeNull();
});
