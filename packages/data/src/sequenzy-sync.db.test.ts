/**
 * What the Sequenzy sync reads, against a real Postgres. Run with `pnpm test:db`
 * (needs TEST_DATABASE_URL with migrations applied); skipped otherwise.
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
const run = Date.now().toString(36);
const at = (day: number) => new Date(Date.UTC(2026, 0, day, 12));
const CUTOFF = "2026-01-20 00:00:00";

d("sequenzySync", () => {
  const me = `sync-me-${run}`;
  const friend = `sync-friend-${run}`;
  const banned = `sync-banned-${run}`;
  const recent = `sync-recent-${run}`;
  const find = async (id: string, cutoff = CUTOFF) =>
    (await data.sequenzySync.listUsers(cutoff)).find((u) => u.id === id);

  beforeAll(async () => {
    dbm = await import("db");
    data = await import("./index.js");
    const { db } = dbm;
    const user = (id: string, createdAt: Date, more = {}) => ({
      id, name: "Alex Morgan", email: `${id}@secret.local`, username: id, emailVerified: true, createdAt, ...more,
    });
    await db.insert(dbm.user).values([
      user(me, at(1)),
      user(friend, at(1)),
      user(banned, at(1), { banned: true }),
      user(recent, at(25)),
    ]);
    const [trip, direct] = [`trip-${run}`, `direct-${run}`];
    await db.insert(dbm.tab).values([
      { id: trip, name: "Secret trip", createdAt: at(2) },
      { id: direct, name: "Direct", isDirect: true, createdAt: at(3) },
    ]);
    await db.insert(dbm.tabMember).values([
      { tabId: trip, userId: me, role: "owner" },
      { tabId: trip, userId: friend, role: "member" },
      { tabId: direct, userId: me },
      { tabId: direct, userId: friend },
    ]);
    await db.insert(dbm.tabParticipant).values({
      tabId: trip, kind: "member", userId: friend, displayName: "Friend", createdByUserId: friend, createdAt: at(4),
    });
    await db.insert(dbm.expenseAuditLog).values(
      [5, 6, 7, 8, 9, 10].map((day) => ({
        expenseId: `e${day}-${run}`, tabId: trip, action: "create", performedById: me, performedAt: at(day),
      })),
    );
  });

  afterAll(async () => {
    if (!dbm) return;
    const { inArray } = await import("drizzle-orm");
    await dbm.db.delete(dbm.tab).where(inArray(dbm.tab.id, [`trip-${run}`, `direct-${run}`]));
    await dbm.db.delete(dbm.user).where(inArray(dbm.user.id, [me, friend, banned, recent]));
    await (dbm.db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  test("lists people from before the cutoff with their counts", async () => {
    expect(await find(me)).toMatchObject({
      createdAt: at(1), groupTabs: 1, friends: 1, expensesAdded: 6, pushEnabled: false,
      profileHash: null, eventsThrough: null,
    });
    expect(await find(banned)).toBeUndefined();
    expect(await find(recent)).toBeUndefined();
  });

  test("lists each milestone once, with its own time and no tab names or ids", async () => {
    const mine = await data.sequenzySync.listEvents(me, null, CUTOFF);
    expect(mine.map((e) => [e.name, e.at])).toEqual([
      ["user.signed_up", at(1)],
      ["tab.created", at(2)],
      ["friend.added", at(3)],
      ["expense.first_created", at(5)],
      ["expense.fifth_created", at(9)],
    ]);
    expect(JSON.stringify(mine)).not.toContain(run);
    expect(await data.sequenzySync.listEvents(me, null, CUTOFF)).toEqual(mine);

    const theirs = await data.sequenzySync.listEvents(friend, null, CUTOFF);
    expect(theirs.map((e) => [e.name, e.at])).toEqual([
      ["user.signed_up", at(1)],
      ["friend.added", at(3)],
      ["tab.joined", at(4)],
    ]);
    expect(theirs.map((e) => e.id).filter((id) => mine.some((e) => e.id === id))).toEqual([]);
  });

  test("leaves out events after the cutoff and ones already sent", async () => {
    const names = async (after: string | null, cutoff: string) =>
      (await data.sequenzySync.listEvents(me, after, cutoff)).map((e) => e.name);
    expect(await names(null, "2026-01-02 00:00:00")).toEqual(["user.signed_up"]);
    expect(await names("2026-01-04 00:00:00", CUTOFF)).toEqual([
      "expense.first_created", "expense.fifth_created",
    ]);
  });

  test("remembers what was sent, and drops removed contacts", async () => {
    await data.sequenzySync.saveProfile(me, "hash-1", "old@secret.local");
    await data.sequenzySync.saveEventsThrough(me, CUTOFF);
    await data.sequenzySync.saveProfile(me, "hash-2", "new@secret.local");
    expect(await find(me)).toMatchObject({ profileHash: "hash-2", sentEmail: "new@secret.local", eventsThrough: CUTOFF });
    await data.sequenzySync.markRemoved(me);
    expect(await find(me)).toBeUndefined();
  });

  test("measures the cutoff in UTC", async () => {
    const cutoff = await data.sequenzySync.cutoff(2);
    const age = Date.now() - new Date(`${cutoff.replace(" ", "T")}Z`).getTime();
    expect(Math.abs(age - 2 * 3_600_000)).toBeLessThan(60_000);
  });
});
