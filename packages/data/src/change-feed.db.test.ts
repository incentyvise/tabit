/**
 * Change feed + ledger read API against a real Postgres.
 *
 * Run with `pnpm test:db` (needs TEST_DATABASE_URL; fails if it is missing).
 * Otherwise skipped unless TEST_DATABASE_URL points at a database with migrations
 * applied (e.g. `TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55432/tabit_test`).
 * Every test uses fresh ids, so it can run against a shared dev database.
 */
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS) {
  throw new Error("REQUIRE_DB_TESTS is set but TEST_DATABASE_URL is not");
}
if (url) {
  process.env.DATABASE_URL = url;
  process.env.CHANGE_FEED_SAFETY_SECONDS = "0";
}

const d = describe.skipIf(!url);

type Mods = {
  dbm: typeof import("db");
  data: typeof import("./index.js");
  drizzle: typeof import("drizzle-orm");
};
let m: Mods;

beforeAll(async () => {
  if (!url) return;
  m = {
    dbm: await import("db"),
    data: await import("./index.js"),
    drizzle: await import("drizzle-orm"),
  };
});

afterAll(async () => {
  if (url) await (m.dbm.db as unknown as { $client: { end(): Promise<void> } }).$client.end();
});

let n = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${++n}`;

async function mkUser(name: string) {
  const id = uid("u");
  await m.dbm.db.insert(m.dbm.user).values({ id, name, email: `${id}@test.local`, username: id });
  return id;
}

async function mkTab(owner: string, others: string[] = [], currency = "INR") {
  const { tab } = m.data;
  const tabId = await tab.create("Trip", owner, currency);
  for (const o of others) await tab.addMember(tabId, o, "member");
  const parts = await m.data.listActiveParticipantsForTab(tabId);
  const pid = (u: string) => parts.find((p) => p.userId === u)!.id;
  return { tabId, pid };
}

async function feed(tabId: string) {
  const { changeLog } = m.dbm;
  const rows = await m.dbm.db
    .select()
    .from(changeLog)
    .where(m.drizzle.eq(changeLog.tabId, tabId))
    .orderBy(changeLog.seq);
  return rows.map((r) => `${r.entityType}:${r.op}`);
}

async function addExpense(
  tabId: string,
  paidBy: { pid: string; uid: string },
  amount: number,
  splits: Array<{ pid: string; uid: string; amount: number }>,
  opts: { date?: Date; description?: string } = {},
) {
  return m.data.expense.create({
    tabId,
    paidById: paidBy.uid,
    paidByParticipantId: paidBy.pid,
    amount,
    currency: "INR",
    originalAmount: amount,
    description: opts.description ?? "Coffee",
    splitType: "custom",
    expenseDate: opts.date ?? new Date("2026-12-12T12:00:00Z"),
    splits: splits.map((s) => ({ participantId: s.pid, userId: s.uid, amount: s.amount })),
    performedById: paidBy.uid,
  });
}

d("change feed emission", () => {
  test("expense create, update, delete and restore each write a row", async () => {
    const a = await mkUser("A");
    const b = await mkUser("B");
    const { tabId, pid } = await mkTab(a, [b]);
    const id = await addExpense(tabId, { pid: pid(a), uid: a }, 100, [
      { pid: pid(a), uid: a, amount: 50 },
      { pid: pid(b), uid: b, amount: 50 },
    ]);
    const base = (await feed(tabId)).filter((x) => x.startsWith("expense")).length;
    expect(base).toBe(1);

    await m.data.expense.update(
      id,
      tabId,
      {
        paidById: a, paidByParticipantId: pid(a), amount: 80, currency: "INR", originalAmount: 80,
        description: "Coffee", splitType: "custom", expenseDate: new Date("2026-12-12T12:00:00Z"),
        splits: [{ participantId: pid(a), userId: a, amount: 80 }], performedById: a,
      },
      { amount: "100", description: "Coffee", paidById: a, paidByParticipantId: pid(a), expenseDate: new Date("2026-12-12T12:00:00Z"), currency: "INR", originalAmount: "100" },
      [],
    );
    await m.data.expense.delete(id, tabId, a);
    await m.data.expense.restore(id, tabId, a);
    const rows = (await feed(tabId)).filter((x) => x.startsWith("expense"));
    expect(rows).toEqual([
      "expense:upsert", "expense:upsert", "expense:delete", "expense:upsert",
    ]);
  });

  test("bulk import writes one row per expense", async () => {
    const a = await mkUser("A");
    const { tabId, pid } = await mkTab(a);
    await m.data.expense.createBulk(
      [1, 2, 3].map((i) => ({
        tabId, paidById: a, paidByParticipantId: pid(a), amount: `${i}.00`, currency: "INR",
        originalAmount: `${i}.00`, description: `E${i}`, splitType: "equal",
        expenseDate: new Date("2026-12-01T12:00:00Z"),
        splits: [{ userId: a, participantId: pid(a), amount: `${i}.00` }],
      })),
      a,
    );
    expect((await feed(tabId)).filter((x) => x === "expense:upsert")).toHaveLength(3);
  });

  test("settlements: create, update, delete", async () => {
    const a = await mkUser("A");
    const b = await mkUser("B");
    const { tabId, pid } = await mkTab(a, [b]);
    const sid = await m.data.settlement.record({
      tabId, fromUserId: b, toUserId: a, fromParticipantId: pid(b), toParticipantId: pid(a),
      amount: 10, settlementDate: new Date("2026-12-14T12:00:00Z"), performedById: b,
    });
    await m.data.settlement.update(sid, tabId, {
      fromUserId: b, toUserId: a, fromParticipantId: pid(b), toParticipantId: pid(a),
      amount: 20, settlementDate: new Date("2026-12-14T12:00:00Z"), performedById: b,
    });
    await m.data.settlement.delete(sid, tabId, b);
    expect((await feed(tabId)).filter((x) => x.startsWith("settlement"))).toEqual([
      "settlement:upsert", "settlement:upsert", "settlement:delete",
    ]);
  });

  test("currency change writes a tab row, a rename does not", async () => {
    const a = await mkUser("A");
    const { tabId } = await mkTab(a);
    await m.data.tab.update(tabId, { name: "Renamed" });
    expect((await feed(tabId)).filter((x) => x.startsWith("tab"))).toEqual([]);
    await m.data.tab.update(tabId, { currency: "USD" });
    expect((await feed(tabId)).filter((x) => x.startsWith("tab"))).toEqual(["tab:upsert"]);
  });

  test("membership joins and leaves are recorded by the database", async () => {
    const a = await mkUser("A");
    const b = await mkUser("B");
    const { tabId } = await mkTab(a);
    await m.data.tab.addMember(tabId, b, "member");
    await m.data.tab.removeMember(tabId, b);
    const rows = await m.dbm.db
      .select()
      .from(m.dbm.changeLog)
      .where(m.drizzle.and(m.drizzle.eq(m.dbm.changeLog.tabId, tabId), m.drizzle.eq(m.dbm.changeLog.subjectUserId, b)))
      .orderBy(m.dbm.changeLog.seq);
    expect(rows.map((r) => r.op)).toEqual(["upsert", "delete"]);
  });

  test("merging a placeholder re-attributes its expenses and settlements", async () => {
    const a = await mkUser("A");
    const b = await mkUser("B");
    const { tabId, pid } = await mkTab(a, [b]);
    const ph = await m.data.createPlaceholderParticipant({ tabId, displayName: "Priya", createdByUserId: a });
    const e = await addExpense(tabId, { pid: pid(a), uid: a }, 100, [
      { pid: pid(a), uid: a, amount: 50 },
      { pid: ph, uid: null as unknown as string, amount: 50 },
    ]);
    const s = await m.data.settlement.record({
      tabId, fromUserId: null, toUserId: a, fromParticipantId: ph, toParticipantId: pid(a),
      amount: 5, settlementDate: new Date("2026-12-14T12:00:00Z"), performedById: a,
    });
    const before = (await feed(tabId)).length;
    await m.data.mergePlaceholderIntoMember({
      tabId, placeholderParticipantId: ph, targetUserId: b, performedByUserId: a,
    });
    const ids = await m.dbm.db
      .select()
      .from(m.dbm.changeLog)
      .where(m.drizzle.and(m.drizzle.eq(m.dbm.changeLog.tabId, tabId), m.drizzle.gt(m.dbm.changeLog.seq, 0)));
    const merged = ids.slice(before).map((r) => `${r.entityType}:${r.entityId}`).sort();
    expect(merged).toEqual([`expense:${e}`, `settlement:${s}`].sort());
  });

  test("a rolled-back mutation writes no row", async () => {
    const a = await mkUser("A");
    const { tabId, pid } = await mkTab(a);
    await expect(
      m.data.changeTransaction(async (tx) => {
        await m.data.expense.insertWithClient(tx, {
          tabId, paidById: a, paidByParticipantId: pid(a), amount: 1, currency: "INR",
          originalAmount: 1, description: "x", splitType: "equal", expenseDate: new Date(),
          splits: [{ participantId: pid(a), userId: a, amount: 1 }], performedById: a,
        });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect((await feed(tabId)).filter((x) => x.startsWith("expense"))).toEqual([]);
  });

  test("committed changes are announced; rolled-back ones are not", async () => {
    const a = await mkUser("A");
    const { tabId, pid } = await mkTab(a);
    const seen: string[][] = [];
    const off = m.data.onChangesCommitted((e) => void seen.push(e.tabIds));
    await addExpense(tabId, { pid: pid(a), uid: a }, 5, [{ pid: pid(a), uid: a, amount: 5 }]);
    await m.data.changeTransaction(async (tx) => {
      await m.data.recordChanges(tx, [{ tabId, entityType: "tab", entityId: tabId, op: "upsert" }]);
    });
    await m.data
      .changeTransaction(async (tx) => {
        await m.data.recordChanges(tx, [{ tabId, entityType: "tab", entityId: tabId, op: "upsert" }]);
        throw new Error("x");
      })
      .catch(() => {});
    off();
    expect(seen.filter((t) => t.includes(tabId))).toHaveLength(2);
  });

  test("hard deletes the app does not do itself (cascades) still reach the feed", async () => {
    const a = await mkUser("A");
    const b = await mkUser("B");
    const { tabId, pid } = await mkTab(a, [b]);
    const sid = await m.data.settlement.record({
      tabId, fromUserId: b, toUserId: a, fromParticipantId: pid(b), toParticipantId: pid(a),
      amount: 10, settlementDate: new Date("2026-12-14T12:00:00Z"), performedById: b,
    });
    await m.dbm.db.delete(m.dbm.settlement).where(m.drizzle.eq(m.dbm.settlement.id, sid));
    const rows = await feed(tabId);
    expect(rows.filter((r) => r === "settlement:delete")).toHaveLength(1);
    // Deleting a user cascades their membership away.
    await m.dbm.db.delete(m.dbm.user).where(m.drizzle.eq(m.dbm.user.id, b));
    const left = await m.dbm.db
      .select()
      .from(m.dbm.changeLog)
      .where(m.drizzle.and(m.drizzle.eq(m.dbm.changeLog.tabId, tabId), m.drizzle.eq(m.dbm.changeLog.subjectUserId, b), m.drizzle.eq(m.dbm.changeLog.op, "delete")));
    expect(left).toHaveLength(1);
  });

  test("a hard-deleted expense produces exactly one delete row", async () => {
    const a = await mkUser("A");
    const { tabId, pid } = await mkTab(a);
    const e = await addExpense(tabId, { pid: pid(a), uid: a }, 5, [{ pid: pid(a), uid: a, amount: 5 }]);
    const id = typeof e === "string" ? e : (e as { id: string }).id;
    await m.dbm.db.delete(m.dbm.expense).where(m.drizzle.eq(m.dbm.expense.id, id));
    expect((await feed(tabId)).filter((r) => r === "expense:delete")).toHaveLength(1);
  });

  test("an open transaction holds the safe head back until it commits", async () => {
    const a = await mkUser("A");
    const { tabId } = await mkTab(a);
    const { changeLog } = m.dbm;
    const before = await m.data.getSafeHeadSeq();
    let heldSeq = 0;
    let headWhileOpen = -1;
    await m.dbm.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(changeLog)
        .values({ tabId, entityType: "tab", entityId: tabId, op: "upsert", subjectUserId: null })
        .returning({ seq: changeLog.seq });
      heldSeq = row!.seq;
      // A later transaction commits a higher seq while this one is still open.
      await m.dbm.db
        .insert(changeLog)
        .values({ tabId, entityType: "tab", entityId: tabId, op: "upsert", subjectUserId: null });
      headWhileOpen = await m.data.getSafeHeadSeq();
    });
    expect(headWhileOpen).toBeLessThan(heldSeq);
    expect(headWhileOpen).toBeGreaterThanOrEqual(before);
    expect(await m.data.getSafeHeadSeq()).toBeGreaterThan(heldSeq);
  });

  test("deleting a tab leaves tombstones for its members", async () => {
    const a = await mkUser("A");
    const b = await mkUser("B");
    const start = await m.data.ledgerSync.getChanges({ userId: b, timeZone: null });
    const { tabId } = await mkTab(a, [b]);
    const first = await m.data.ledgerSync.getChanges({ userId: b, cursor: start.nextCursor, timeZone: null });
    expect(first.changes.some((c) => c.tabId === tabId && c.entityType === "membership")).toBe(true);
    await m.data.tab.delete(tabId);
    const page = await m.data.ledgerSync.getChanges({ userId: b, cursor: first.nextCursor, timeZone: null });
    expect(page.changes).toEqual([
      expect.objectContaining({ tabId, entityType: "tab", entityId: tabId, state: "deleted" }),
    ]);
  });
});

d("get_tab_ledger", () => {
  async function setup() {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const gauri = await mkUser("Gauri");
    const t = await mkTab(me, [sam, gauri]);
    return { me, sam, gauri, ...t };
  }

  test("balance equals getBalancesForTab; payer with no share; deleted excluded; others' settlement ignored", async () => {
    const { me, sam, gauri, tabId, pid } = await setup();
    // I pay 100 for Sam and Gauri only (no share for me).
    await addExpense(tabId, { pid: pid(me), uid: me }, 100, [
      { pid: pid(sam), uid: sam, amount: 50 },
      { pid: pid(gauri), uid: gauri, amount: 50 },
    ]);
    // Sam pays 60, split three ways.
    await addExpense(tabId, { pid: pid(sam), uid: sam }, 60, [
      { pid: pid(me), uid: me, amount: 20 },
      { pid: pid(sam), uid: sam, amount: 20 },
      { pid: pid(gauri), uid: gauri, amount: 20 },
    ], { description: "Lunch", date: new Date("2026-12-13T12:00:00Z") });
    const gone = await addExpense(tabId, { pid: pid(me), uid: me }, 999, [
      { pid: pid(me), uid: me, amount: 999 },
    ]);
    await m.data.expense.delete(gone, tabId, me);
    // Sam pays Gauri: must not move my balance.
    await m.data.settlement.record({
      tabId, fromUserId: gauri, toUserId: sam, fromParticipantId: pid(gauri), toParticipantId: pid(sam),
      amount: 20, settlementDate: new Date("2026-12-14T12:00:00Z"), performedById: gauri,
    });

    const ledger = await m.data.ledgerSync.getTabLedger({ userId: me, tabId, timeZone: "Asia/Kolkata" });
    const mine = (await m.data.tab.getBalancesForTab(tabId)).find((b) => b.userId === me)!;
    expect(ledger.balance).toBe(mine.amount.toFixed(2));
    expect(ledger.balance).toBe("80.00");
    expect(ledger.items.map((i) => i.type === "expense" && i.description)).toEqual(["Coffee", "Lunch"]);
    const coffee = ledger.items[0]!;
    expect(coffee.type === "expense" && coffee.myShare).toBe("0.00");
    expect(coffee.type === "expense" && coffee.paidBy.isMe).toBe(true);
    // The settlement between Sam and Gauri is not mine.
    expect(ledger.items.some((i) => i.type === "settlement")).toBe(false);
    expect(ledger.tab).toMatchObject({ id: tabId, kind: "group", currency: "INR" });
    expect(Number(ledger.cursor)).toBeGreaterThan(0);
  });

  test("balanceAsOf only counts events dated before `from`", async () => {
    const { me, sam, tabId, pid } = await setup();
    await addExpense(tabId, { pid: pid(me), uid: me }, 100, [
      { pid: pid(me), uid: me, amount: 50 }, { pid: pid(sam), uid: sam, amount: 50 },
    ], { date: new Date("2026-11-30T12:00:00Z") });
    await addExpense(tabId, { pid: pid(sam), uid: sam }, 40, [
      { pid: pid(me), uid: me, amount: 40 },
    ], { description: "On the day", date: new Date("2026-12-01T12:00:00Z") });
    const l = await m.data.ledgerSync.getTabLedger({ userId: me, tabId, from: "2026-12-01", timeZone: "UTC" });
    expect(l.balanceAsOf).toEqual({ date: "2026-12-01", amount: "50.00" });
    expect(l.balance).toBe("10.00");
    expect(l.items.map((i) => i.date)).toEqual(["2026-12-01"]);
  });

  test("pages with nextCursor", async () => {
    const { me, tabId, pid } = await setup();
    for (let i = 0; i < 5; i++) {
      await addExpense(tabId, { pid: pid(me), uid: me }, 10, [{ pid: pid(me), uid: me, amount: 10 }], {
        description: `E${i}`, date: new Date(`2026-12-0${i + 1}T12:00:00Z`),
      });
    }
    const p1 = await m.data.ledgerSync.getTabLedger({ userId: me, tabId, timeZone: "UTC", limit: 2 });
    expect(p1.items).toHaveLength(2);
    const p2 = await m.data.ledgerSync.getTabLedger({ userId: me, tabId, timeZone: "UTC", limit: 2, pageCursor: p1.nextCursor });
    const p3 = await m.data.ledgerSync.getTabLedger({ userId: me, tabId, timeZone: "UTC", limit: 2, pageCursor: p2.nextCursor });
    expect([...p1.items, ...p2.items, ...p3.items].map((i) => i.type === "expense" && i.description)).toEqual(["E0", "E1", "E2", "E3", "E4"]);
    expect(p3.nextCursor).toBeUndefined();
  });

  test("version changes only when a relevant field does", async () => {
    const { me, sam, tabId, pid } = await setup();
    const id = await addExpense(tabId, { pid: pid(me), uid: me }, 100, [
      { pid: pid(me), uid: me, amount: 50 }, { pid: pid(sam), uid: sam, amount: 50 },
    ]);
    const v1 = (await m.data.ledgerSync.getTabLedger({ userId: me, tabId, timeZone: "UTC" })).items[0]!.version;
    const v1b = (await m.data.ledgerSync.getTabLedger({ userId: me, tabId, timeZone: "UTC" })).items[0]!.version;
    expect(v1b).toBe(v1);
    await m.dbm.db.update(m.dbm.expense).set({ description: "Tea" }).where(m.drizzle.eq(m.dbm.expense.id, id));
    const v2 = (await m.data.ledgerSync.getTabLedger({ userId: me, tabId, timeZone: "UTC" })).items[0]!.version;
    expect(v2).not.toBe(v1);
  });

  test("a non-member gets not_found", async () => {
    const { tabId } = await setup();
    const stranger = await mkUser("S");
    await expect(
      m.data.ledgerSync.getTabLedger({ userId: stranger, tabId, timeZone: null }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

d("get_expense_breakdown", () => {
  test("shares sum to the total, merged participants resolved, refusals", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const out = await mkUser("Out");
    const { tabId, pid } = await mkTab(me, [sam]);
    const ph = await m.data.createPlaceholderParticipant({ tabId, displayName: "Priya", createdByUserId: me });
    const e = await addExpense(tabId, { pid: pid(me), uid: me }, 90, [
      { pid: pid(me), uid: me, amount: 30 },
      { pid: pid(sam), uid: sam, amount: 30 },
      { pid: ph, uid: null as unknown as string, amount: 30 },
    ]);
    await m.data.mergePlaceholderIntoMember({ tabId, placeholderParticipantId: ph, targetUserId: sam, performedByUserId: me });
    const b = await m.data.ledgerSync.getExpenseBreakdown({ userId: me, expenseId: e, timeZone: "UTC" });
    expect(b.shares.reduce((s, r) => s + Number(r.amount), 0)).toBe(90);
    expect(b.shares).toEqual(expect.arrayContaining([
      { name: "You", isMe: true, amount: "30.00" },
      { name: "Sam", isMe: false, amount: "60.00" },
    ]));
    expect(b.paidBy).toEqual({ name: "You", isMe: true });
    expect(b.tab.id).toBe(tabId);

    await expect(m.data.ledgerSync.getExpenseBreakdown({ userId: out, expenseId: e, timeZone: null }))
      .rejects.toMatchObject({ code: "not_found" });
    await m.data.expense.delete(e, tabId, me);
    await expect(m.data.ledgerSync.getExpenseBreakdown({ userId: me, expenseId: e, timeZone: null }))
      .rejects.toMatchObject({ code: "not_found" });
  });

  test("a member whose tab expense does not involve them is refused", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const gauri = await mkUser("Gauri");
    const { tabId, pid } = await mkTab(me, [sam, gauri]);
    const e = await addExpense(tabId, { pid: pid(sam), uid: sam }, 10, [{ pid: pid(gauri), uid: gauri, amount: 10 }]);
    await expect(m.data.ledgerSync.getExpenseBreakdown({ userId: me, expenseId: e, timeZone: null }))
      .rejects.toMatchObject({ code: "forbidden" });
  });
});

d("get_changes", () => {
  test("no cursor starts from now; later changes are delivered, collapsed, with balances", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const { tabId, pid } = await mkTab(me, [sam]);
    const start = await m.data.ledgerSync.getChanges({ userId: me, timeZone: "UTC" });
    expect(start.changes).toEqual([]);
    expect(start.hasMore).toBe(false);

    const id = await addExpense(tabId, { pid: pid(me), uid: me }, 100, [
      { pid: pid(me), uid: me, amount: 50 }, { pid: pid(sam), uid: sam, amount: 50 },
    ]);
    await m.dbm.db.update(m.dbm.expense).set({ description: "Edited" }).where(m.drizzle.eq(m.dbm.expense.id, id));
    await m.data.changeTransaction((tx) => m.data.recordChanges(tx, [{ tabId, entityType: "expense", entityId: id, op: "upsert" }]));
    const page = await m.data.ledgerSync.getChanges({ userId: me, cursor: start.nextCursor, timeZone: "UTC" });
    const exp = page.changes.filter((c) => c.entityType === "expense");
    expect(exp).toHaveLength(1);
    expect(exp[0]).toMatchObject({ state: "present", entityId: id, item: { description: "Edited", myShare: "50.00" } });
    expect(page.balances[tabId]).toBe("50.00");
    expect(Number(page.nextCursor)).toBeGreaterThanOrEqual(Number(exp[0]!.seq));
    const again = await m.data.ledgerSync.getChanges({ userId: me, cursor: page.nextCursor, timeZone: "UTC" });
    expect(again.changes).toEqual([]);
  });

  test("deleted and not_involved states", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const gauri = await mkUser("Gauri");
    const { tabId, pid } = await mkTab(me, [sam, gauri]);
    const start = await m.data.ledgerSync.getChanges({ userId: me, timeZone: "UTC" });
    const mine = await addExpense(tabId, { pid: pid(me), uid: me }, 10, [{ pid: pid(me), uid: me, amount: 10 }]);
    const notMine = await addExpense(tabId, { pid: pid(sam), uid: sam }, 10, [{ pid: pid(gauri), uid: gauri, amount: 10 }]);
    await m.data.expense.delete(mine, tabId, me);
    const sid = await m.data.settlement.record({
      tabId, fromUserId: gauri, toUserId: sam, fromParticipantId: pid(gauri), toParticipantId: pid(sam),
      amount: 5, settlementDate: new Date("2026-12-14T12:00:00Z"), performedById: gauri,
    });
    const page = await m.data.ledgerSync.getChanges({ userId: me, cursor: start.nextCursor, timeZone: "UTC" });
    const state = (id: string) => page.changes.find((c) => c.entityId === id)?.state;
    expect(state(mine)).toBe("deleted");
    expect(state(notMine)).toBe("not_involved");
    expect(state(sid)).toBe("not_involved");
    expect(page.changes.find((c) => c.entityId === notMine)?.item).toBeUndefined();
  });

  test("losing access, tabs the caller left, and no leakage across users", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const other = await mkUser("Other");
    const { tabId, pid } = await mkTab(me, [sam]);
    const private1 = await mkTab(other);
    const start = await m.data.ledgerSync.getChanges({ userId: sam, timeZone: "UTC" });
    await addExpense(private1.tabId, { pid: private1.pid(other), uid: other }, 5, [{ pid: private1.pid(other), uid: other, amount: 5 }]);
    await m.data.tab.removeMember(tabId, sam);
    const afterRemoval = await addExpense(tabId, { pid: pid(me), uid: me }, 7, [{ pid: pid(me), uid: me, amount: 7 }]);
    const page = await m.data.ledgerSync.getChanges({ userId: sam, cursor: start.nextCursor, timeZone: "UTC" });
    expect(page.changes.map((c) => `${c.entityType}:${c.state}`)).toEqual(["membership:left"]);
    expect(page.changes.some((c) => c.entityId === afterRemoval)).toBe(false);
    expect(page.changes.some((c) => c.tabId === private1.tabId)).toBe(false);
    expect(page.balances).toEqual({});
  });

  test("pages with hasMore and honours tabIds", async () => {
    const me = await mkUser("Me");
    const t1 = await mkTab(me);
    const t2 = await mkTab(me);
    const start = await m.data.ledgerSync.getChanges({ userId: me, timeZone: "UTC" });
    for (let i = 0; i < 5; i++) {
      await addExpense(t1.tabId, { pid: t1.pid(me), uid: me }, 1, [{ pid: t1.pid(me), uid: me, amount: 1 }]);
    }
    await addExpense(t2.tabId, { pid: t2.pid(me), uid: me }, 1, [{ pid: t2.pid(me), uid: me, amount: 1 }]);
    const p1 = await m.data.ledgerSync.getChanges({ userId: me, cursor: start.nextCursor, limit: 3, tabIds: [t1.tabId], timeZone: "UTC" });
    expect(p1.changes).toHaveLength(3);
    expect(p1.hasMore).toBe(true);
    const p2 = await m.data.ledgerSync.getChanges({ userId: me, cursor: p1.nextCursor, limit: 3, tabIds: [t1.tabId], timeZone: "UTC" });
    expect(p2.changes).toHaveLength(2);
    expect(p2.hasMore).toBe(false);
    expect([...p1.changes, ...p2.changes].every((c) => c.tabId === t1.tabId)).toBe(true);
  });

  test("a cursor older than the retained history is cursor_expired; garbage is invalid_cursor", async () => {
    const me = await mkUser("Me");
    const { tabId, pid } = await mkTab(me);
    await addExpense(tabId, { pid: pid(me), uid: me }, 1, [{ pid: pid(me), uid: me, amount: 1 }]);
    const head = Number((await m.data.ledgerSync.getChanges({ userId: me, timeZone: "UTC" })).nextCursor);
    await m.dbm.db.update(m.dbm.changeLog).set({ createdAt: new Date("2020-01-01") }).where(m.drizzle.lte(m.dbm.changeLog.seq, head));
    await m.data.pruneChangeLog(90);
    await expect(m.data.ledgerSync.getChanges({ userId: me, cursor: "1", timeZone: "UTC" }))
      .rejects.toMatchObject({ code: "cursor_expired" });
    await expect(m.data.ledgerSync.getChanges({ userId: me, cursor: "abc", timeZone: "UTC" }))
      .rejects.toMatchObject({ code: "invalid_cursor" });
    // A cursor at the pruned boundary is still fine.
    await expect(m.data.ledgerSync.getChanges({ userId: me, cursor: String(head), timeZone: "UTC" })).resolves.toBeTruthy();
  });
});
