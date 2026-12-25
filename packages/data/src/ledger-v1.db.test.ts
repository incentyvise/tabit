/**
 * The data behind the public REST API (`/api/v1`), against a real Postgres:
 * tab lists, ledger paging and reconciliation, expense detail, the change feed
 * with created/updated/deleted. Run with `pnpm test:db` (needs TEST_DATABASE_URL
 * with migrations applied); skipped otherwise. Every test uses fresh ids.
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

type Mods = { dbm: typeof import("db"); data: typeof import("./index.js"); drizzle: typeof import("drizzle-orm") };
let m: Mods;

beforeAll(async () => {
  if (!url) return;
  m = { dbm: await import("db"), data: await import("./index.js"), drizzle: await import("drizzle-orm") };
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
  const tabId = await m.data.tab.create("Trip", owner, currency);
  for (const o of others) await m.data.tab.addMember(tabId, o, "member");
  const parts = await m.data.listActiveParticipantsForTab(tabId);
  const pid = (u: string) => parts.find((p) => p.userId === u)!.id;
  return { tabId, pid };
}

const day = (iso: string) => new Date(`${iso}T12:00:00Z`);

async function addExpense(
  tabId: string,
  payer: { pid: string; uid: string },
  amount: number,
  splits: Array<{ pid: string; uid: string; amount: number }>,
  opts: { date?: string; description?: string } = {},
) {
  return m.data.expense.create({
    tabId,
    paidById: payer.uid,
    paidByParticipantId: payer.pid,
    amount,
    currency: "INR",
    originalAmount: amount,
    description: opts.description ?? "Coffee",
    splitType: "custom",
    expenseDate: day(opts.date ?? "2026-12-12"),
    splits: splits.map((s) => ({ participantId: s.pid, userId: s.uid, amount: s.amount })),
    performedById: payer.uid,
  });
}

async function settle(
  tabId: string,
  from: { pid: string; uid: string },
  to: { pid: string; uid: string },
  amount: number,
  date: string,
) {
  return m.data.settlement.record({
    tabId,
    fromUserId: from.uid,
    toUserId: to.uid,
    fromParticipantId: from.pid,
    toParticipantId: to.pid,
    amount,
    settlementDate: day(date),
    performedById: from.uid,
  });
}

const ledger = (userId: string, tabId: string, extra: Record<string, unknown> = {}) =>
  m.data.ledgerSync.getTabLedger({ userId, tabId, timeZone: "UTC", ...extra });

/** Every item of a ledger, page by page. `between(pageIndex)` runs after each page is read. */
async function readAll(
  userId: string,
  tabId: string,
  opts: { limit: number; from?: string; between?: (page: number) => Promise<void> },
) {
  const items: Awaited<ReturnType<typeof ledger>>["items"] = [];
  let cursor: string | undefined;
  let first: Awaited<ReturnType<typeof ledger>> | undefined;
  for (let page = 0; page < 50; page++) {
    const p = await ledger(userId, tabId, { limit: opts.limit, from: opts.from, pageCursor: cursor });
    first ??= p;
    items.push(...p.items);
    if (!p.nextCursor) break;
    cursor = p.nextCursor;
    await opts.between?.(page);
  }
  return { items, first: first! };
}

d("tabs", () => {
  test("lists group tabs by default, direct tabs on request, with balance, counts and stable paging", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const t1 = await mkTab(me, [sam]);
    await addExpense(t1.tabId, { pid: t1.pid(me), uid: me }, 100, [
      { pid: t1.pid(me), uid: me, amount: 40 },
      { pid: t1.pid(sam), uid: sam, amount: 60 },
    ]);
    const t2 = await mkTab(me);
    const t3 = await mkTab(me);

    const groups = await m.data.ledgerSync.listTabs({ userId: me, includeDirect: false, limit: 50, timeZone: null });
    expect(groups.nextCursor).toBeNull();
    expect(groups.items.map((t) => t.id).sort()).toEqual([t1.tabId, t2.tabId, t3.tabId].sort());
    const trip = groups.items.find((t) => t.id === t1.tabId)!;
    expect(trip).toMatchObject({ kind: "group", currency: "INR", memberCount: 2, expenseCount: 1, balance: "60.00", archived: false });
    expect(trip.lastActivity).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(groups.items.find((t) => t.id === t2.tabId)).toMatchObject({ expenseCount: 0, lastActivity: null, balance: "0.00" });

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 5; i++) {
      const p = await m.data.ledgerSync.listTabs({ userId: me, includeDirect: false, limit: 1, cursor, timeZone: null });
      seen.push(...p.items.map((t) => t.id));
      if (!p.nextCursor) break;
      cursor = p.nextCursor;
    }
    expect(seen.sort()).toEqual([t1.tabId, t2.tabId, t3.tabId].sort());
    await expect(
      m.data.ledgerSync.listTabs({ userId: me, includeDirect: false, limit: 1, cursor: "garbage", timeZone: null }),
    ).rejects.toMatchObject({ code: "invalid_cursor" });
  });

  test("getTab returns members with balances that add up, and null for a stranger", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const stranger = await mkUser("Stranger");
    const { tabId, pid } = await mkTab(me, [sam]);
    await addExpense(tabId, { pid: pid(me), uid: me }, 100, [
      { pid: pid(me), uid: me, amount: 40 },
      { pid: pid(sam), uid: sam, amount: 60 },
    ]);
    const tab = (await m.data.ledgerSync.getTab({ userId: me, tabId }))!;
    expect(tab.balance).toBe("60.00");
    expect(tab.members.map((x) => [x.name, x.isMe, x.balance]).sort()).toEqual(
      [["You", true, "60.00"], [expect.any(String), false, "-60.00"]].sort(),
    );
    expect(tab.members.reduce((s, x) => s + Number(x.balance), 0)).toBeCloseTo(0, 2);
    expect(await m.data.ledgerSync.getTab({ userId: stranger, tabId })).toBeNull();
  });
});

d("ledger", () => {
  test("paging by cursor never skips or repeats an item while the ledger is edited between pages", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const { tabId, pid } = await mkTab(me, [sam]);
    const meP = { pid: pid(me), uid: me };
    const samP = { pid: pid(sam), uid: sam };
    const both = (a: number, b: number) => [
      { ...meP, amount: a },
      { ...samP, amount: b },
    ];

    const ids: string[] = [];
    for (let i = 1; i <= 6; i++) {
      // Two items share a date so the (date, type, id) tie-break is exercised.
      ids.push(await addExpense(tabId, meP, 100, both(50, 50), { date: `2026-12-0${Math.ceil(i / 2)}`, description: `E${i}` }));
    }
    const sid = await settle(tabId, samP, meP, 10, "2026-12-02");
    const before = (await readAll(me, tabId, { limit: 100 })).items.map((i) => i.id);
    expect(before).toHaveLength(7);

    let edited = false;
    const paged = await readAll(me, tabId, {
      limit: 2,
      between: async (page) => {
        if (page !== 0 || edited) return;
        edited = true;
        // While the client is mid-scan: a new item sorts before the cursor, one after, one is deleted.
        await addExpense(tabId, meP, 20, both(10, 10), { date: "2026-11-01", description: "early" });
        await addExpense(tabId, meP, 20, both(10, 10), { date: "2026-12-30", description: "late" });
        await m.data.expense.delete(ids[5]!, tabId, me);
      },
    });
    const got = paged.items.map((i) => i.id);
    expect(new Set(got).size).toBe(got.length); // no repeats
    // Everything that was there, still there, and not touched by the edits, shows up exactly once.
    for (const id of [...ids.slice(0, 5), sid]) expect(got.filter((g) => g === id)).toHaveLength(1);
    // The new item after the cursor is picked up; the one before it was already behind us.
    expect(paged.items.some((i) => i.type === "expense" && i.description === "late")).toBe(true);
    expect(paged.items.some((i) => i.type === "expense" && i.description === "early")).toBe(false);
    // The deleted one is not listed (it was on a later page).
    expect(got).not.toContain(ids[5]);
  });

  test("balanceAsOf + the effect of every item from `from` equals balance, for every `from`", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const { tabId, pid } = await mkTab(me, [sam]);
    const meP = { pid: pid(me), uid: me };
    const samP = { pid: pid(sam), uid: sam };
    await addExpense(tabId, meP, 1210, [{ ...meP, amount: 605 }, { ...samP, amount: 605 }], { date: "2026-11-17" });
    await addExpense(tabId, samP, 300, [{ ...meP, amount: 100 }, { ...samP, amount: 200 }], { date: "2026-11-20" });
    await settle(tabId, samP, meP, 250, "2026-11-25");
    await addExpense(tabId, meP, 90.5, [{ ...meP, amount: 30.25 }, { ...samP, amount: 60.25 }], { date: "2026-12-01" });
    const gone = await addExpense(tabId, meP, 999, [{ ...meP, amount: 999 }], { date: "2026-12-02" });
    await m.data.expense.delete(gone, tabId, me);

    for (const from of ["2026-11-01", "2026-11-17", "2026-11-18", "2026-11-25", "2026-12-01", "2026-12-31"]) {
      const all = await readAll(me, tabId, { limit: 2, from });
      const balance = Math.round(Number(all.first.balance) * 100);
      const asOf = Math.round(Number(all.first.balanceAsOf!.amount) * 100);
      const delta = all.items.reduce((s, i) => s + m.data.itemBalanceDeltaCents(i), 0);
      expect(asOf + delta, `from ${from}`).toBe(balance);
      expect(all.first.balanceAsOf!.date).toBe(from);
    }
    const t = await m.data.ledgerSync.getTab({ userId: me, tabId });
    expect((await ledger(me, tabId)).balance).toBe(t!.balance);
  });

  test("`to` bounds the items but not the balance", async () => {
    const me = await mkUser("Me");
    const { tabId, pid } = await mkTab(me);
    const meP = { pid: pid(me), uid: me };
    await addExpense(tabId, meP, 10, [{ ...meP, amount: 10 }], { date: "2026-12-01" });
    await addExpense(tabId, meP, 20, [{ ...meP, amount: 20 }], { date: "2026-12-10" });
    const l = await ledger(me, tabId, { from: "2026-12-01", to: "2026-12-05" });
    expect(l.items).toHaveLength(1);
    expect(l.balance).toBe("0.00");
  });

  test("a stranger gets not_found, never an empty ledger", async () => {
    const me = await mkUser("Me");
    const stranger = await mkUser("Stranger");
    const { tabId } = await mkTab(me);
    await expect(ledger(stranger, tabId)).rejects.toMatchObject({ code: "not_found" });
    await expect(ledger(me, "no-such-tab")).rejects.toMatchObject({ code: "not_found" });
  });
});

d("expense and settlement detail", () => {
  test("shares and payers add up to the total; deleted, foreign and unrelated expenses are absent", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const gauri = await mkUser("Gauri");
    const stranger = await mkUser("Stranger");
    const { tabId, pid } = await mkTab(me, [sam, gauri]);
    const meP = { pid: pid(me), uid: me };
    const samP = { pid: pid(sam), uid: sam };
    const gauriP = { pid: pid(gauri), uid: gauri };
    const dinner = await addExpense(tabId, meP, 1210, [{ ...meP, amount: 605 }, { ...samP, amount: 605 }], { description: "Dinner" });
    // Does not involve me: Sam paid, only Gauri owes.
    const notMine = await addExpense(tabId, samP, 50, [{ ...gauriP, amount: 50 }], { description: "Not mine" });
    const gone = await addExpense(tabId, meP, 5, [{ ...meP, amount: 5 }]);
    await m.data.expense.delete(gone, tabId, me);

    const found = await m.data.ledgerSync.getExpenseDetails({
      userId: me,
      expenseIds: [dinner, notMine, gone, "nope"],
      timeZone: "UTC",
    });
    expect(found.map((e) => e.id)).toEqual([dinner]);
    const e = found[0]!;
    expect(e).toMatchObject({ type: "expense", description: "Dinner", total: "1210.00", currency: "INR", tab: { id: tabId, name: "Trip" } });
    expect(e.shares.map((s) => Math.round(Number(s.amount) * 100)).reduce((a, b) => a + b, 0)).toBe(121000);
    expect(e.payers).toHaveLength(1);
    expect(e.payers[0]).toMatchObject({ isMe: true, amount: "1210.00" });
    expect(e.shares.filter((s) => s.isMe)).toHaveLength(1);
    expect(e.myShare).toBe("605.00");
    expect(Date.parse(e.updatedAt)).toBeGreaterThanOrEqual(Date.parse(e.createdAt));
    expect(e.createdBy).toMatchObject({ isMe: true });

    // The version in the detail is the one in the ledger.
    const ledgerItem = (await ledger(me, tabId)).items.find((i) => i.id === dinner)!;
    expect(ledgerItem.version).toBe(e.version);

    expect(await m.data.ledgerSync.getExpenseDetails({ userId: stranger, expenseIds: [dinner], timeZone: "UTC" })).toEqual([]);
    // Gauri is in the tab but the dinner does not involve her.
    expect(await m.data.ledgerSync.getExpenseDetails({ userId: gauri, expenseIds: [dinner], timeZone: "UTC" })).toEqual([]);
  });

  test("a settlement is visible to its parties only", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const gauri = await mkUser("Gauri");
    const { tabId, pid } = await mkTab(me, [sam, gauri]);
    const sid = await settle(tabId, { pid: pid(sam), uid: sam }, { pid: pid(me), uid: me }, 25, "2026-12-14");
    const s = await m.data.ledgerSync.getSettlementDetail({ userId: me, settlementId: sid, timeZone: "UTC" });
    expect(s).toMatchObject({ type: "settlement", amount: "25.00", currency: "INR", date: "2026-12-14", note: null, tab: { id: tabId } });
    expect(s!.to.isMe).toBe(true);
    expect(await m.data.ledgerSync.getSettlementDetail({ userId: gauri, settlementId: sid, timeZone: "UTC" })).toBeNull();
    expect(await m.data.ledgerSync.getSettlementDetail({ userId: me, settlementId: "nope", timeZone: "UTC" })).toBeNull();
  });
});

d("change feed as the REST API sees it", () => {
  test("a new expense is `created` even when its createdAt was set by the application", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const { tabId, pid } = await mkTab(me, [sam]);
    const meP = { pid: pid(me), uid: me };
    const samP = { pid: pid(sam), uid: sam };
    const start = await m.data.ledgerSync.getChanges({ userId: me, timeZone: "UTC" });
    const id = await addExpense(tabId, meP, 100, [{ ...meP, amount: 50 }, { ...samP, amount: 50 }]);
    // As an import or a recurring job would: a creation time unrelated to the log's.
    await m.dbm.db
      .update(m.dbm.expense)
      .set({ createdAt: new Date(Date.now() - 5_000) })
      .where(m.drizzle.eq(m.dbm.expense.id, id));
    const page = await m.data.ledgerSync.getChanges({ userId: me, cursor: start.nextCursor, timeZone: "UTC" });
    const [change] = m.data.toApiChanges(page.changes).filter((c) => c.kind === "expense");
    expect(change).toMatchObject({ op: "created", id });
  });

  test("a direct tab has the same name in the list and in the detail", async () => {
    const me = await mkUser("Me");
    const friend = await mkUser("Alex Friend");
    const tabId = await m.data.tab.createDirect(me, friend, "INR");
    const list = await m.data.ledgerSync.listTabs({ userId: me, includeDirect: true, limit: 200, timeZone: null });
    const listed = list.items.find((t) => t.id === tabId)!;
    const detail = (await m.data.ledgerSync.getTab({ userId: me, tabId }))!;
    expect(listed.name).toBe("Alex Friend");
    expect(detail.name).toBe(listed.name);
    expect(detail).toMatchObject({ kind: "direct", memberCount: 2, expenseCount: 0, lastActivity: null });
  });

  test("created, updated and deleted, with versions, tombstones and the caller's own changes", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const { tabId, pid } = await mkTab(me, [sam]);
    const meP = { pid: pid(me), uid: me };
    const samP = { pid: pid(sam), uid: sam };
    const start = await m.data.ledgerSync.getChanges({ userId: me, timeZone: "UTC" });

    const id = await addExpense(tabId, meP, 100, [{ ...meP, amount: 50 }, { ...samP, amount: 50 }]);
    const p1 = await m.data.ledgerSync.getChanges({ userId: me, cursor: start.nextCursor, timeZone: "UTC" });
    const c1 = m.data.toApiChanges(p1.changes).filter((c) => c.kind === "expense");
    expect(c1).toEqual([expect.objectContaining({ op: "created", id, tabId, version: expect.any(String) })]);
    const v1 = c1[0]!.version;

    await m.data.expense.update(
      id,
      tabId,
      {
        paidById: me, paidByParticipantId: pid(me), amount: 80, currency: "INR", originalAmount: 80,
        description: "Coffee", splitType: "custom", expenseDate: day("2026-12-12"),
        splits: [{ participantId: pid(me), userId: me, amount: 30 }, { participantId: pid(sam), userId: sam, amount: 50 }],
        performedById: me,
      },
      { amount: "100", description: "Coffee", paidById: me, paidByParticipantId: pid(me), expenseDate: day("2026-12-12"), currency: "INR", originalAmount: "100" },
      [],
    );
    const p2 = await m.data.ledgerSync.getChanges({ userId: me, cursor: p1.nextCursor, timeZone: "UTC" });
    const c2 = m.data.toApiChanges(p2.changes).filter((c) => c.kind === "expense");
    expect(c2).toEqual([expect.objectContaining({ op: "updated", id })]);
    expect(c2[0]!.version).not.toBe(v1);

    await m.data.expense.delete(id, tabId, me);
    const p3 = await m.data.ledgerSync.getChanges({ userId: me, cursor: p2.nextCursor, timeZone: "UTC" });
    expect(m.data.toApiChanges(p3.changes).filter((c) => c.kind === "expense")).toEqual([
      expect.objectContaining({ op: "deleted", id, version: null }),
    ]);

    // Created and edited inside one page still reads as a creation.
    const id2 = await addExpense(tabId, meP, 10, [{ ...meP, amount: 10 }]);
    await m.data.expense.update(
      id2, tabId,
      { paidById: me, paidByParticipantId: pid(me), amount: 12, currency: "INR", originalAmount: 12, description: "Coffee", splitType: "custom", expenseDate: day("2026-12-12"), splits: [{ participantId: pid(me), userId: me, amount: 12 }], performedById: me },
      { amount: "10", description: "Coffee", paidById: me, paidByParticipantId: pid(me), expenseDate: day("2026-12-12"), currency: "INR", originalAmount: "10" },
      [],
    );
    const p4 = await m.data.ledgerSync.getChanges({ userId: me, cursor: p3.nextCursor, timeZone: "UTC" });
    expect(m.data.toApiChanges(p4.changes).filter((c) => c.kind === "expense")).toEqual([
      expect.objectContaining({ op: "created", id: id2 }),
    ]);
  });

  test("losing access to a tab is a tab tombstone; joining is a tab creation", async () => {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const { tabId } = await mkTab(me);
    const samStart = await m.data.ledgerSync.getChanges({ userId: sam, timeZone: "UTC" });
    await m.data.tab.addMember(tabId, sam, "member");
    const joined = await m.data.ledgerSync.getChanges({ userId: sam, cursor: samStart.nextCursor, timeZone: "UTC" });
    expect(m.data.toApiChanges(joined.changes).filter((c) => c.kind === "tab")).toEqual([
      expect.objectContaining({ op: "created", id: tabId, tabId, version: expect.any(String) }),
    ]);
    await m.data.tab.removeMember(tabId, sam);
    const left = await m.data.ledgerSync.getChanges({ userId: sam, cursor: joined.nextCursor, timeZone: "UTC" });
    expect(m.data.toApiChanges(left.changes).filter((c) => c.kind === "tab")).toEqual([
      expect.objectContaining({ op: "deleted", id: tabId, version: null }),
    ]);
  });

  test("an expired cursor is cursor_expired, and a garbage one is invalid_cursor", async () => {
    const me = await mkUser("Me");
    const { tabId, pid } = await mkTab(me);
    const meP = { pid: pid(me), uid: me };
    await addExpense(tabId, meP, 10, [{ ...meP, amount: 10 }]);
    const head = Number((await m.data.ledgerSync.getChanges({ userId: me, timeZone: "UTC" })).nextCursor);
    await m.dbm.db
      .update(m.dbm.changeLog)
      .set({ createdAt: new Date("2020-01-01") })
      .where(m.drizzle.lte(m.dbm.changeLog.seq, head));
    await m.data.pruneChangeLog(90);
    await expect(m.data.ledgerSync.getChanges({ userId: me, cursor: "1", timeZone: "UTC" })).rejects.toMatchObject({
      code: "cursor_expired",
    });
    await expect(m.data.ledgerSync.getChanges({ userId: me, cursor: "x1", timeZone: "UTC" })).rejects.toMatchObject({
      code: "invalid_cursor",
    });
  });
});

d("archiving a tab", () => {
  const archivedAt = async (tabId: string) => (await m.data.tab.getWithMembers(tabId))!.archivedAt;

  async function settledTab() {
    const me = await mkUser("Me");
    const sam = await mkUser("Sam");
    const { tabId, pid } = await mkTab(me, [sam]);
    const meP = { pid: pid(me), uid: me };
    const samP = { pid: pid(sam), uid: sam };
    await addExpense(tabId, meP, 100, [{ ...meP, amount: 40 }, { ...samP, amount: 60 }]);
    const pay = () => settle(tabId, samP, meP, 60, "2026-12-13");
    return { me, tabId, meP, samP, pay };
  }

  test("only works when settled, and shows in the list, the tab and the feed", async () => {
    const { me, tabId, pay } = await settledTab();
    expect(await m.data.tab.archive(tabId)).toBe("unsettled");
    expect(await archivedAt(tabId)).toBeNull();
    await pay();
    const start = await m.data.ledgerSync.getChanges({ userId: me, timeZone: "UTC" });

    expect(await m.data.tab.archive(tabId)).toBe("archived");
    const list = async (archived?: boolean) =>
      (await m.data.ledgerSync.listTabs({ userId: me, includeDirect: false, archived, limit: 50, timeZone: null })).items;
    expect(await list()).toMatchObject([{ id: tabId, archived: true }]);
    expect(await list(true)).toHaveLength(1);
    expect(await list(false)).toHaveLength(0);
    expect(await m.data.ledgerSync.getTab({ userId: me, tabId })).toMatchObject({ archived: true });
    const feed = async (cursor: string) => {
      const page = await m.data.ledgerSync.getChanges({ userId: me, cursor, timeZone: "UTC" });
      return { cursor: page.nextCursor, changes: m.data.toApiChanges(page.changes) };
    };
    const archived = await feed(start.nextCursor);
    expect(archived.changes).toMatchObject([{ kind: "tab", op: "updated", id: tabId }]);

    // Again changes nothing, so it announces nothing.
    expect(await m.data.tab.archive(tabId)).toBe("archived");
    expect((await feed(archived.cursor)).changes).toEqual([]);

    await m.data.tab.unarchive(tabId);
    expect(await archivedAt(tabId)).toBeNull();
    const back = await feed(archived.cursor);
    expect(back.changes).toMatchObject([{ kind: "tab", op: "updated", id: tabId }]);
    expect(back.changes[0]!.version).not.toBe(archived.changes[0]!.version);
  });

  test("a new or deleted entry brings it back, a rename doesn't", async () => {
    const { me, tabId, meP, pay } = await settledTab();
    const settlementId = await pay();

    await m.data.tab.archive(tabId);
    await m.data.tab.update(tabId, { name: "Old trip" });
    expect(await archivedAt(tabId)).not.toBeNull();

    const extra = await addExpense(tabId, meP, 10, [{ ...meP, amount: 10 }]);
    expect(await archivedAt(tabId)).toBeNull();

    expect(await m.data.tab.archive(tabId)).toBe("archived");
    await m.data.expense.delete(extra, tabId, me);
    expect(await archivedAt(tabId)).toBeNull();

    expect(await m.data.tab.archive(tabId)).toBe("archived");
    await m.data.settlement.delete(settlementId, tabId, me);
    expect(await archivedAt(tabId)).toBeNull();
    expect(await m.data.tab.archive(tabId)).toBe("unsettled");
  });

  test("an expense being saved at the same moment wins", async () => {
    const { me, tabId, meP, samP, pay } = await settledTab();
    await pay();
    let archiving: Promise<string> | undefined;
    await m.data.changeTransaction(async (tx) => {
      await m.data.expense.insertWithClient(tx, {
        tabId, paidById: me, paidByParticipantId: meP.pid, amount: 20, currency: "INR",
        originalAmount: 20, description: "Late", splitType: "custom", expenseDate: day("2026-12-14"),
        splits: [{ participantId: samP.pid, userId: samP.uid, amount: 20 }], performedById: me,
      });
      archiving = m.data.tab.archive(tabId);
      // Long enough for it to see a settled tab and wait for this transaction.
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(await archiving).toBe("changed");
    expect(await archivedAt(tabId)).toBeNull();
  });
});
