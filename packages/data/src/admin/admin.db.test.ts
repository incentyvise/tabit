/**
 * The admin console's queries, against a real Postgres: they are raw SQL, so
 * types can't catch a renamed column. Run with `pnpm test:db` (needs
 * TEST_DATABASE_URL with migrations applied); skipped otherwise.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS) {
  throw new Error("REQUIRE_DB_TESTS is set but TEST_DATABASE_URL is not");
}
if (url) process.env.DATABASE_URL = url;

const d = describe.skipIf(!url);

let dbm: typeof import("db");
let data: typeof import("../index.js");
let admin: (typeof import("./index.js"))["admin"];

const run = Date.now().toString(36);
const page = { limit: 50, offset: 0 };

d("admin queries", () => {
  const alex = `adm-alex-${run}`;
  const sam = `adm-sam-${run}`;
  let trip: string, direct: string, dinner: string;

  async function add(tabId: string, description: string, amount: number) {
    const parts = await data.listActiveParticipantsForTab(tabId);
    const id = (userId: string) => parts.find((p) => p.userId === userId)!.id;
    return data.expense.create({
      tabId,
      paidById: alex,
      paidByParticipantId: id(alex),
      amount,
      currency: "EUR",
      originalAmount: amount,
      description,
      splitType: "equal",
      expenseDate: new Date("2026-05-01T12:00:00Z"),
      splits: [
        { participantId: id(alex), userId: alex, amount: amount / 2 },
        { participantId: id(sam), userId: sam, amount: amount / 2 },
      ],
      performedById: alex,
    });
  }

  beforeAll(async () => {
    dbm = await import("db");
    data = await import("../index.js");
    admin = data.admin;
    await dbm.db.insert(dbm.user).values([
      { id: alex, name: `Alex ${run}`, email: `${alex}@example.com`, username: alex },
      { id: sam, name: "", email: `${sam}@example.com`, username: sam },
    ]);
    trip = await data.tab.create(`Lisbon 100% ${run}`, alex, "EUR");
    await data.tab.addMember(trip, sam, "member");
    direct = await data.tab.create("Direct", alex, "EUR");
    await data.tab.addMember(direct, sam, "member");
    await dbm.db.update(dbm.tab).set({ isDirect: true }).where(eq(dbm.tab.id, direct));
    const made = await add(trip, `Dinner ${run}`, 40);
    dinner = typeof made === "string" ? made : (made as { id: string }).id;
    await add(direct, `Taxi ${run}`, 10);
  });

  afterAll(async () => {
    await dbm.db.delete(dbm.adminAction).where(eq(dbm.adminAction.adminUserId, alex));
    await dbm.db.delete(dbm.tab).where(inArray(dbm.tab.id, [trip, direct]));
    await dbm.db.delete(dbm.user).where(inArray(dbm.user.id, [alex, sam]));
  });

  test("finds people by name, and counts what they did", async () => {
    const found = await admin.users.list({ ...page, search: `Alex ${run}` });
    expect(found.total).toBe(1);
    expect(found.items[0]).toMatchObject({ id: alex, expenseCount: 2 });
    expect((await admin.users.list({ ...page, search: run, filter: "noTabs" })).total).toBe(0);
  });

  test("shows what a tab is worth and who owes", async () => {
    const found = await admin.tabs.list({ ...page, search: `100% ${run}` });
    expect(found.items.map((t) => t.id)).toEqual([trip]);
    const balances = await admin.ledger.balances(trip, "EUR");
    expect(JSON.stringify(balances)).toContain("20");
  });

  test("calls a friend tab what it is, not by its stored name", async () => {
    const { items } = await admin.ledger.listExpenses({ ...page, search: run, sort: "amount", dir: "asc" });
    expect(items.map((e) => e.tabName)).toEqual(["Friend tab", `Lisbon 100% ${run}`]);
    // Someone who hasn't picked a name is shown by their username.
    expect(await admin.ops.names([sam, "gone"], [direct])).toEqual({ [sam]: sam, [direct]: "Friend tab" });
    expect(await admin.ops.names([], [])).toEqual({});
  });

  test("keeps the ledger history of an expense", async () => {
    const audit = await admin.ledger.audit({ ...page, entityId: dinner });
    expect(audit.items).toHaveLength(1);
    expect(audit.items[0]).toMatchObject({ source: "expense", action: "create", userId: alex, tabId: trip });
    expect(audit.items[0]!.at).toBeInstanceOf(Date);
  });

  test("logs, finds and removes notes, and only notes", async () => {
    const entry = { adminUserId: alex, adminEmail: `${alex}@example.com`, targetType: "user", targetId: sam };
    await admin.log.record({ ...entry, action: "note", details: { note: `Refund ${run}` } });
    await admin.log.record({ ...entry, action: "ban", details: { reason: "Spam" } });
    const [note] = (await admin.log.list({ ...page, search: `refund ${run}` })).items;
    expect(note).toMatchObject({ action: "note", targetId: sam });
    const [ban] = (await admin.log.list({ ...page, targetId: sam, action: "ban" })).items;
    expect(await admin.log.deleteNote(ban!.id)).toBeNull();
    expect(await admin.log.deleteNote(note!.id)).toMatchObject({ id: note!.id });
    expect((await admin.log.list({ ...page, targetId: sam })).total).toBe(1);
  });

  test("searches everything at once, by name or id", async () => {
    const kinds = (await admin.search(run)).map((h) => h.kind);
    expect(new Set(kinds)).toEqual(new Set(["user", "tab", "expense"]));
    expect((await admin.search(dinner))[0]).toMatchObject({ kind: "expense", id: dinner });
  });

  test("every filter and sort is valid SQL", async () => {
    const range = { from: new Date(0), to: new Date() };
    for (const filter of ["admins", "banned", "unfinished", "active7d", "inactive30d", "noTabs", "push"] as const)
      await admin.users.list({ ...page, filter });
    for (const sort of ["name", "createdAt", "lastSeenAt", "tabCount", "expenseCount"] as const)
      await admin.users.list({ ...page, sort, dir: "asc" });
    for (const status of ["active30d", "quiet90d", "empty", "archived"] as const) await admin.tabs.list({ ...page, status });
    for (const sort of ["createdAt", "lastActivityAt", "volume", "memberCount", "name"] as const)
      await admin.tabs.list({ ...page, sort });
    await admin.ledger.listExpenses({ ...page, ...range, via: "mcp", minAmount: 1, maxAmount: 9, currency: "EUR", splitType: "equal" });
    await admin.ledger.listSettlements({ ...page, ...range, search: "a", via: "app", sort: "amount" });
    await admin.ledger.audit({ ...page, ...range, action: "update", via: "app" });
    await admin.recurring.rules({ ...page, search: "a", status: "overdue" });
    await admin.recurring.rules({ tabId: trip });
    await admin.invites.list({ ...page, search: "a", status: "pending" });
    for (const sort of ["users", "writes", "lastUsedAt", "createdAt"] as const)
      await admin.apps.list({ ...page, search: "a", status: "used", sort });
    await admin.apps.webhooks({ ...page, search: "a", status: "failing" });
    await admin.apps.webhookDeliveries({ ...page, status: "failed" });
    await admin.ops.aiCalls({ ...page, days: 30, outcome: "failed" });
  });

  test("every summary and detail page is valid SQL", async () => {
    expect((await admin.users.get(alex))?.user.id).toBe(alex);
    expect((await admin.tabs.get(trip))?.tab.id).toBe(trip);
    expect(await admin.ledger.getExpense(dinner)).toBeTruthy();
    for (const days of [7, 365]) {
      await admin.growth.timeseries(days);
      await admin.growth.overview(days);
    }
    await admin.growth.funnel(null);
    expect(await admin.growth.retention(4)).toHaveLength(4);
    await admin.growth.breakdowns(30);
    await admin.recurring.overview();
    await admin.invites.counts();
    await admin.apps.webhookStats();
    await admin.ops.push();
    await admin.ops.aiStats(30);
    await admin.ops.system();
  });

  test("reports a split that doesn't add up", async () => {
    const wrong = async () => JSON.stringify(await admin.checks()).includes(dinner);
    expect(await wrong()).toBe(false);
    await dbm.db.update(dbm.expense).set({ amount: "41" }).where(eq(dbm.expense.id, dinner));
    expect(await wrong()).toBe(true);
  });
});
