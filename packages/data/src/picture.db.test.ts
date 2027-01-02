/**
 * Who hears about a new profile picture, against a real Postgres. Run with
 * `pnpm test:db` (needs TEST_DATABASE_URL with migrations applied); skipped otherwise.
 */
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS) {
  throw new Error("REQUIRE_DB_TESTS is set but TEST_DATABASE_URL is not");
}
if (url) process.env.DATABASE_URL = url;

test.skipIf(!url)("getViewerIds: tab members, tabs left behind and waiting requests", async () => {
  const { db, friendRequest, tabInviteRequest, user } = await import("db");
  const data = await import("./index.js");
  const mkUser = async (name: string) => {
    const id = randomUUID();
    await db.insert(user).values({ id, name, email: `${id}@secret.local`, username: `${name}_${id}` });
    return id;
  };
  const me = await mkUser("me");
  expect(await data.picture.getViewerIds(me)).toEqual([me]);

  const together = await mkUser("together");
  const former = await mkUser("former");
  const asked = await mkUser("asked");
  const inviter = await mkUser("inviter");
  const declined = await mkUser("declined");
  await mkUser("stranger");

  const trip = await data.tab.create("Trip", me, "EUR");
  await data.tab.addMember(trip, together, "member");
  const old = await data.tab.create("Old flat", former, "EUR");
  await data.tab.addMember(old, me, "member");
  // Without an entry, leaving the tab would remove every trace of them.
  const mine = (await data.listActiveParticipantsForTab(old)).find((p) => p.userId === me)!.id;
  await data.expense.create({
    tabId: old,
    paidById: me,
    paidByParticipantId: mine,
    amount: 10,
    currency: "EUR",
    originalAmount: 10,
    description: "Milk",
    splitType: "equal",
    expenseDate: new Date(),
    splits: [{ participantId: mine, userId: me, amount: 10 }],
    performedById: me,
  });
  await data.tab.removeMember(old, me);
  const theirs = await data.tab.create("Theirs", inviter, "EUR");
  await db.insert(tabInviteRequest).values({ tabId: theirs, fromUserId: inviter, toUserId: me });
  await db.insert(friendRequest).values([
    { fromUserId: me, toUserId: asked },
    { fromUserId: me, toUserId: declined, status: "rejected" },
  ]);

  const viewers = await data.picture.getViewerIds(me);
  expect(viewers.sort()).toEqual([me, together, former, asked, inviter].sort());
});
