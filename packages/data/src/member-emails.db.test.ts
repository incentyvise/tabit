/**
 * People in a tab never get each other's email address, against a real Postgres.
 * Run with `pnpm test:db` (needs TEST_DATABASE_URL with migrations applied);
 * skipped otherwise.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS) {
  throw new Error("REQUIRE_DB_TESTS is set but TEST_DATABASE_URL is not");
}
if (url) process.env.DATABASE_URL = url;

async function setup() {
  const dbm = await import("db");
  const data = await import("./index.js");
  const mkUser = async (name: string, username: string | null = null) => {
    const id = randomUUID();
    await dbm.db.insert(dbm.user).values({ id, name, email: `${id}@secret.local`, username });
    return id;
  };
  return { dbm, data, mkUser };
}

test.skipIf(!url)("nothing members read has an email address, even for people without a name", async () => {
  const { data, mkUser } = await setup();
  const me = await mkUser("Me");
  const nameless = await mkUser("");

  const seen: Record<string, unknown> = {};
  for (const direct of [false, true]) {
    const tabId = direct
      ? await data.tab.createDirect(me, nameless, "EUR")
      : await data.tab.create("Trip", me, "EUR");
    if (!direct) await data.tab.addMember(tabId, nameless, "member");
    const placeholder = await data.createPlaceholderParticipant({ tabId, displayName: "Priya", createdByUserId: me });
    const people = await data.listActiveParticipantsForTab(tabId);
    const mine = people.find((p) => p.userId === me)!.id;
    const theirs = people.find((p) => p.userId === nameless)!.id;
    const expenseId = await data.expense.create({
      tabId,
      paidById: nameless,
      paidByParticipantId: theirs,
      amount: 30,
      currency: "EUR",
      originalAmount: 30,
      description: "Milk",
      splitType: "equal",
      expenseDate: new Date(),
      splits: [
        { participantId: mine, userId: me, amount: 10 },
        { participantId: theirs, userId: nameless, amount: 10 },
        { participantId: placeholder, userId: null, amount: 10 },
      ],
      performedById: nameless,
    });
    const settlementId = await data.settlement.record({
      tabId,
      fromUserId: me,
      toUserId: nameless,
      fromParticipantId: mine,
      toParticipantId: theirs,
      amount: 5,
      settlementDate: new Date(),
      performedById: nameless,
    });
    await data.mergePlaceholderIntoMember({
      tabId,
      placeholderParticipantId: placeholder,
      targetUserId: nameless,
      performedByUserId: nameless,
    });
    Object.assign(seen, {
      [`${direct} tab`]: await data.tab.getWithMembers(tabId),
      [`${direct} balances`]: await data.tab.getBalancesForTab(tabId),
      [`${direct} participants`]: await data.listActiveParticipantsForTab(tabId),
      [`${direct} expense`]: await data.expense.getById(expenseId),
      [`${direct} expenses`]: await data.expense.getForTab(tabId),
      [`${direct} expense history`]: await data.expense.getAuditLog(expenseId),
      [`${direct} payment`]: await data.settlement.getById(settlementId),
      [`${direct} payments`]: await data.settlement.getForTab(tabId),
      [`${direct} payment history`]: await data.settlement.getAuditLog(settlementId),
      [`${direct} synced tab`]: await data.ledgerSync.getTab({ userId: me, tabId }),
      [`${direct} synced ledger`]: await data.ledgerSync.getTabLedger({ userId: me, tabId, timeZone: "UTC" }),
      [`${direct} notification`]: await data.tab.getTabInfoForNotifications(tabId, me),
    });
  }
  seen.activity = await data.activity.getForUser(me);
  seen.friends = await data.tab.getDirectTabsForUser(me);
  seen.people = await data.tab.getPeopleForUserTabs(me);

  for (const [what, value] of Object.entries(seen)) {
    expect(value, what).toBeTruthy();
    expect(JSON.stringify(value), what).not.toContain("@secret.local");
  }
});

test.skipIf(!url)("the migration replaces emails saved as names", async () => {
  const { dbm, data, mkUser } = await setup();
  const { eq, sql } = await import("drizzle-orm");
  const username = `u${randomUUID().slice(0, 8)}`;
  const people = { Ana: await mkUser("Ana"), [`@${username}`]: await mkUser("", username), Member: await mkUser("") };
  const tabId = await data.tab.create("Trip", people.Ana!, "EUR");
  for (const id of Object.values(people)) {
    if (id !== people.Ana) await data.tab.addMember(tabId, id, "member");
    await dbm.db
      .update(dbm.tabParticipant)
      .set({ displayName: `${id}@secret.local` })
      .where(eq(dbm.tabParticipant.userId, id));
    await dbm.db.insert(dbm.tabEvent).values({
      tabId,
      type: "placeholder_merged",
      performedByUserId: id,
      payload: { targetDisplayName: `${id}@secret.local`, placeholderDisplayName: "Priya" },
    });
    await dbm.db.insert(dbm.expenseAuditLog).values({
      expenseId: randomUUID(),
      tabId,
      action: "placeholder_merge",
      performedById: id,
      changes: { targetDisplayName: `${id}@secret.local`, placeholderDisplayName: "Priya" },
    });
  }

  const file = new URL("../../db/drizzle/0035_remove_emails_from_names.sql", import.meta.url);
  for (const statement of readFileSync(file, "utf8").split("--> statement-breakpoint")) {
    await dbm.db.execute(sql.raw(statement));
  }

  const names = Object.keys(people).sort();
  const participants = await data.listActiveParticipantsForTab(tabId);
  expect(participants.map((p) => p.displayName).sort()).toEqual(names);
  const payloads = [
    (await dbm.db.select().from(dbm.tabEvent).where(eq(dbm.tabEvent.tabId, tabId))).map((e) => e.payload),
    (await dbm.db.select().from(dbm.expenseAuditLog).where(eq(dbm.expenseAuditLog.tabId, tabId))).map(
      (a) => a.changes as Record<string, unknown>,
    ),
  ];
  for (const rows of payloads) {
    expect(rows.map((p) => p.targetDisplayName).sort()).toEqual(names);
    expect(rows.every((p) => p.placeholderDisplayName === "Priya")).toBe(true);
  }
});
