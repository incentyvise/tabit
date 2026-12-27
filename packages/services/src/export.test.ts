import { describe, expect, test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import type { UserExportRows } from "data";
import { buildExportDocument, buildExportZip, buildTabCsv, exportFileName } from "./export.js";

const at = new Date("2026-03-10T12:00:00Z");

function participant(id: string, tabId: string, kind: string, userId: string | null, displayName: string) {
  return {
    id,
    tabId,
    kind,
    userId,
    displayName,
    createdByUserId: "me",
    mergedIntoParticipantId: null as string | null,
    mergedAt: null as Date | null,
    createdAt: at,
    updatedAt: at,
  };
}

const source = { source: null, sourceClientId: null, sourceClientName: null };

function fixture(): UserExportRows {
  return {
    profile: {
      id: "me",
      name: "Ana",
      username: "ana",
      email: "ana@example.com",
      emailVerified: true,
      image: null,
      defaultCurrency: "EUR",
      timezone: "Europe/Lisbon",
      createdAt: at,
      updatedAt: at,
    },
    picture: null,
    preferences: [{ key: "theme", value: "dark", updatedAt: at }],
    signInMethods: [{ providerId: "credential", createdAt: at }],
    sessions: [],
    devices: [],
    aiUsage: [],
    friendRequests: [
      { id: "fr1", fromUserId: "me", toUserId: "bob", status: "accepted", createdAt: at },
    ],
    connectedApps: [],
    memberships: [{ tabId: "t1", role: "owner" }],
    people: [{ id: "bob", name: "Bob", username: "bob" }],
    tabs: [{ id: "t1", name: "Lisbon trip", isDirect: false, currency: "EUR", createdAt: at, archivedAt: null }],
    members: [
      { tabId: "t1", userId: "me", role: "owner" },
      { tabId: "t1", userId: "bob", role: "member" },
    ],
    participants: [
      participant("p-me", "t1", "member", "me", "Ana"),
      participant("p-bob", "t1", "member", "bob", "Bob"),
      participant("p-cy", "t1", "placeholder", null, "=Cy"),
    ],
    expenses: [
      {
        id: "e1",
        tabId: "t1",
        paidById: "me",
        paidByParticipantId: null,
        recurringRuleId: null,
        amount: "90.00",
        currency: "USD",
        originalAmount: "97.20",
        description: "Dinner, with \"wine\"",
        splitType: "equal",
        expenseDate: new Date("2026-03-01T12:00:00Z"),
        ...source,
        createdAt: at,
        deletedAt: null,
      },
      {
        id: "e2",
        tabId: "t1",
        paidById: null,
        paidByParticipantId: "p-cy",
        recurringRuleId: null,
        amount: "10.00",
        currency: "EUR",
        originalAmount: "10.00",
        description: "Deleted taxi",
        splitType: "equal",
        expenseDate: new Date("2026-03-02T12:00:00Z"),
        ...source,
        createdAt: at,
        deletedAt: at,
      },
    ],
    splits: [
      { id: "s1", expenseId: "e1", userId: "me", participantId: null, amount: "30.00", weight: null },
      { id: "s2", expenseId: "e1", userId: "bob", participantId: null, amount: "30.00", weight: null },
      { id: "s3", expenseId: "e1", userId: null, participantId: "p-cy", amount: "30.00", weight: null },
      { id: "s4", expenseId: "e2", userId: "me", participantId: null, amount: "10.00", weight: null },
    ],
    reactions: [{ expenseId: "e1", userId: "bob", emoji: "🍷", createdAt: at }],
    settlements: [
      {
        id: "st1",
        tabId: "t1",
        fromUserId: "bob",
        toUserId: "me",
        fromParticipantId: null,
        toParticipantId: null,
        amount: "30.00",
        currency: null,
        originalAmount: null,
        settlementDate: new Date("2026-03-05T12:00:00Z"),
        ...source,
        createdAt: at,
      },
    ],
    recurringRules: [],
    expenseHistory: [
      {
        id: "a1",
        expenseId: "e2",
        tabId: "t1",
        action: "delete",
        performedById: "bob",
        ...source,
        performedAt: at,
        changes: null,
      },
    ],
    settlementHistory: [],
    events: [],
  };
}

function parseCsv(csv: string): string[][] {
  // Good enough for the fixture: only the description cell is quoted.
  return csv
    .trim()
    .split("\r\n")
    .map((line) => {
      const cells: string[] = [];
      let cur = "";
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quoted && ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') quoted = !quoted;
        else if (ch === "," && !quoted) {
          cells.push(cur);
          cur = "";
        } else cur += ch;
      }
      cells.push(cur);
      return cells;
    });
}

describe("buildTabCsv", () => {
  const rows = fixture();
  const csv = buildTabCsv(rows, "t1", [...rows.people, { id: "me", name: "Ana", username: "ana" }], "Europe/Lisbon");
  const lines = parseCsv(csv);

  test("uses Splitwise's columns with one column per person", () => {
    expect(lines[0]).toEqual(["Date", "Description", "Category", "Cost", "Currency", "Ana", "Bob", "'=Cy"]);
  });

  test("writes paid minus owed per person, leaving deleted expenses out", () => {
    expect(lines[1]).toEqual(["2026-03-01", 'Dinner, with "wine"', "General", "90.00", "EUR", "60.00", "-30.00", "-30.00"]);
    expect(lines.some((l) => l[1] === "Deleted taxi")).toBe(false);
  });

  test("writes payments like Splitwise does", () => {
    expect(lines[2]).toEqual(["2026-03-05", "Bob paid Ana", "Payment", "30.00", "EUR", "-30.00", "30.00", "0.00"]);
  });

  test("ends with each person's balance", () => {
    expect(lines[lines.length - 1]).toEqual(["", "Total balance", "", "", "EUR", "30.00", "0.00", "-30.00"]);
  });

  test("every row has exactly one payer and adds up to zero, as the importer needs", () => {
    for (const line of lines.slice(1, -2)) {
      const nets = line.slice(5).map(Number);
      expect(nets.filter((n) => n > 0)).toHaveLength(1);
      expect(Math.abs(nets.reduce((a, b) => a + b, 0))).toBeLessThan(0.001);
    }
  });
});

describe("buildExportDocument", () => {
  const doc = buildExportDocument(fixture(), at);

  test("includes deleted expenses, history and reactions", () => {
    const tab = doc.tabs[0]!;
    expect(tab.expenses.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(tab.expenses[1]!.deletedAt).toEqual(at);
    expect(tab.expenses[0]!.reactions[0]).toMatchObject({ userId: "bob", name: "Bob", emoji: "🍷" });
    expect(tab.history.expenses[0]).toMatchObject({ action: "delete", by: { userId: "bob", name: "Bob" } });
  });

  test("keeps the entered currency next to the tab's", () => {
    expect(doc.tabs[0]!.expenses[0]).toMatchObject({
      amount: "90.00",
      currency: "EUR",
      originalAmount: "97.20",
      originalCurrency: "USD",
    });
  });

  test("computes balances from the ledger", () => {
    expect(doc.tabs[0]!.balances).toEqual([
      { participantId: "p-me", name: "Ana", amount: "30.00" },
      { participantId: "p-bob", name: "Bob", amount: "0.00" },
      { participantId: "p-cy", name: "=Cy", amount: "-30.00" },
    ]);
  });

  test("never includes other people's email addresses", () => {
    const json = JSON.stringify(doc);
    expect(json).toContain("ana@example.com");
    expect(json).not.toMatch(/bob@/);
    expect(doc.people).toEqual([{ userId: "bob", name: "Bob", username: "bob" }]);
  });

  test("follows placeholder merges to the member who holds the balance", () => {
    const rows = fixture();
    rows.participants[2]!.mergedIntoParticipantId = "p-bob";
    const merged = buildExportDocument(rows, at);
    expect(merged.tabs[0]!.balances.map((b) => [b.name, b.amount])).toEqual([
      ["Ana", "30.00"],
      ["Bob", "-30.00"],
    ]);
  });
});

describe("buildExportZip", () => {
  test("holds a README, the JSON and a CSV per tab", () => {
    const files = unzipSync(buildExportZip(fixture(), at));
    expect(Object.keys(files).sort()).toEqual(["README.txt", "tabit-data.json", "tabs/Lisbon trip.csv"]);
    const doc = JSON.parse(strFromU8(files["tabit-data.json"]!));
    expect(doc.schemaVersion).toBe(1);
    expect(doc.account.email).toBe("ana@example.com");
  });

  test("holds the profile picture when there is one", () => {
    const picture = new Uint8Array([0xff, 0xd8, 1, 2, 3]);
    const files = unzipSync(buildExportZip({ ...fixture(), picture }, at));
    expect(files["profile-picture.jpg"]).toEqual(picture);
  });

  test("names friend tabs after the friend and keeps file names unique", () => {
    const rows = fixture();
    rows.tabs.push(
      { id: "t2", name: "Direct", isDirect: true, currency: "EUR", createdAt: at, archivedAt: null },
      { id: "t3", name: "Lisbon trip", isDirect: false, currency: "EUR", createdAt: at, archivedAt: null },
    );
    rows.members.push({ tabId: "t2", userId: "me", role: "member" }, { tabId: "t2", userId: "bob", role: "member" });
    const zip = unzipSync(buildExportZip(rows, at));
    const files = Object.keys(zip);
    expect(files).toContain("tabs/Friend - Bob.csv");
    // No ledger rows or participants yet: both people still get a column.
    expect(strFromU8(zip["tabs/Friend - Bob.csv"]!).split("\r\n")[0]).toBe("Date,Description,Category,Cost,Currency,Ana,Bob");
    expect(files).toContain("tabs/Lisbon trip (2).csv");
  });
});

test("exportFileName", () => {
  expect(exportFileName(at, "zip")).toBe("tabit-export-2026-03-10.zip");
  expect(exportFileName(at, "csv", "Lisbon trip!")).toBe("tabit-lisbon-trip-2026-03-10.csv");
});
