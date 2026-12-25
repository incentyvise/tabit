/**
 * Search over all tabs, against a real Postgres. Run with `pnpm test:db` (needs
 * TEST_DATABASE_URL with migrations applied); skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS) {
  throw new Error("REQUIRE_DB_TESTS is set but TEST_DATABASE_URL is not");
}
if (url) process.env.DATABASE_URL = url;

const d = describe.skipIf(!url);

let dbm: typeof import("db");
let data: typeof import("./index.js");

let n = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${++n}`;

async function mkUser(name: string) {
  const id = uid("u");
  await dbm.db.insert(dbm.user).values({ id, name, email: `${id}@secret.local`, username: `${name.split(" ")[0]!.toLowerCase()}_${id}` });
  return id;
}

d("search", () => {
  let me: string, priya: string, sam: string, stranger: string;
  let trip: string, direct: string, hidden: string;

  async function add(tabId: string, payer: string, description: string, amount: number, date: string) {
    const parts = await data.listActiveParticipantsForTab(tabId);
    const pid = parts.find((p) => p.userId === payer)!.id;
    return data.expense.create({
      tabId,
      paidById: payer,
      paidByParticipantId: pid,
      amount,
      currency: "EUR",
      originalAmount: amount,
      description,
      splitType: "equal",
      expenseDate: new Date(`${date}T12:00:00Z`),
      splits: [{ participantId: pid, userId: payer, amount }],
      performedById: payer,
    });
  }

  const find = async (search: string, page: { limit?: number; offset?: number } = {}) => {
    const r = await data.getActivityForUser(me, { limit: 20, ...page, search });
    if (Array.isArray(r)) throw new Error("expected a page");
    return {
      total: r.total,
      names: r.items.map((i) => (i.type === "expense" ? i.description : i.type)),
    };
  };

  beforeAll(async () => {
    dbm = await import("db");
    data = await import("./index.js");
    [me, priya, sam, stranger] = await Promise.all([
      mkUser("Alex Morgan"),
      mkUser("Priya Nair"),
      mkUser("Sam Okafor"),
      mkUser("Zed Stranger"),
    ]);
    trip = await data.tab.create("Lisbon trip", me, "EUR");
    await data.tab.addMember(trip, priya, "member");
    direct = await data.tab.create("internal-name", me, "EUR");
    await data.tab.addMember(direct, sam, "member");
    await dbm.db.execute(`update tab set "isDirect" = true where id = '${direct}'`);
    hidden = await data.tab.create("Lisbon secret", stranger, "EUR");

    await add(trip, me, "Taxi to Belém", 41, "2026-12-01");
    await add(trip, priya, "Seafood dinner", 86.4, "2026-12-02");
    await add(direct, sam, "Dinner at Luigi’s", 38.5, "2026-12-03");
    await add(hidden, stranger, "Dinner nobody sees", 41, "2026-12-04");
    const parts = await data.listActiveParticipantsForTab(trip);
    const pid = (u: string) => parts.find((p) => p.userId === u)!.id;
    await data.settlement.record({
      tabId: trip,
      fromUserId: priya,
      toUserId: me,
      fromParticipantId: pid(priya),
      toParticipantId: pid(me),
      amount: 50,
      settlementDate: new Date("2026-12-05T12:00:00Z"),
      performedById: priya,
    });
    await data.recurringExpense.insertRule({
      tabId: trip,
      ownerUserId: me,
      status: "active",
      schedule: { type: "monthly_nth", dayOfMonth: 1 },
      template: { description: "Internet", amount: 39.99, currency: "EUR" },
      startsOn: "2027-01-01",
      endsOn: null,
      maxCount: null,
      postedCount: 0,
      nextDueKey: "2027-01-01",
    });
  });

  afterAll(async () => {
    await (dbm.db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  test("finds by description, newest first, only in your own tabs", async () => {
    expect(await find("dinner")).toEqual({
      total: 2,
      names: ["Dinner at Luigi’s", "Seafood dinner"],
    });
  });

  test("every word has to match, in the text, the payer or the tab", async () => {
    expect((await find("lisbon taxi")).names).toEqual(["Taxi to Belém"]);
    expect((await find("dinner priya")).names).toEqual(["Seafood dinner"]);
    expect((await find("dinner sam")).names).toEqual(["Dinner at Luigi’s"]);
    expect((await find("taxi sam")).names).toEqual([]);
  });

  test("finds amounts, payments and straight apostrophes", async () => {
    expect((await find("€86.40")).names).toEqual(["Seafood dinner"]);
    expect((await find("86")).names).toEqual(["Seafood dinner"]);
    expect((await find("payment priya")).names).toEqual(["settlement"]);
    expect((await find("luigi's")).names).toEqual(["Dinner at Luigi’s"]);
  });

  test("never matches email, the hidden name of a friend tab, or wildcards", async () => {
    for (const text of ["secret.local", "internal-name", "%", "@"]) {
      expect(await find(text)).toEqual({ total: 0, names: [] });
    }
  });

  test("pages", async () => {
    const all = await find("lisbon");
    expect(all.total).toBe(3);
    expect((await find("lisbon", { limit: 1, offset: 1 })).names).toEqual([all.names[1]]);
  });

  test("directory: people in group tabs and repeating expenses", async () => {
    const { people } = await data.searchDirectory(me, "nair");
    expect(people).toMatchObject([{ userId: priya, name: "Priya Nair", tabId: trip }]);
    // Yourself, friends' own tabs and strangers aren't listed.
    for (const text of ["alex", "okafor", "stranger"]) {
      expect((await data.searchDirectory(me, text)).people).toEqual([]);
    }
    for (const text of ["internet", "repeating lisbon"]) {
      expect((await data.searchDirectory(me, text)).repeating).toMatchObject([
        { description: "Internet", amount: 39.99, currency: "EUR", tabName: "Lisbon trip" },
      ]);
    }
    expect((await data.searchDirectory(stranger, "internet")).repeating).toEqual([]);
  });

  test("someone who left the tab isn't listed", async () => {
    const left = await mkUser("Lena Gone");
    await data.tab.addMember(trip, left, "member");
    expect((await data.searchDirectory(me, "lena")).people).toHaveLength(1);
    await dbm.db.execute(`delete from tab_member where "userId" = '${left}'`);
    expect((await data.searchDirectory(me, "lena")).people).toEqual([]);
  });
});
