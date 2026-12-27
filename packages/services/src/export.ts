import { strToU8, zipSync } from "fflate";
import { DateTime } from "luxon";
import {
  userExport,
  type ExportPersonRow,
  type TabExportRows,
  type UserExportRows,
} from "data";

/**
 * "Download my data": everything a user can see in Tab It, as one ZIP with a
 * complete JSON file and a spreadsheet-friendly CSV per tab. The CSVs use
 * Splitwise's export layout, so they open in any spreadsheet and import back
 * into Tab It (or any other app that reads Splitwise files).
 */

export const EXPORT_SCHEMA_VERSION = 1;

type TabRows = Omit<TabExportRows, "people" | "timezone">;
type Participant = TabRows["participants"][number];

type Ledger = {
  /** Active (not merged) participants, in column order. */
  columns: Array<{ participantId: string; header: string }>;
  /** Resolve a stored user id / participant id to an active participant id. */
  resolve: (ref: { participantId?: string | null; userId?: string | null }) => string | null;
  nameOf: (participantId: string | null) => string;
};

function toCents(value: string | number): number {
  return Math.round(Number(value) * 100);
}

function money(cents: number): string {
  const fixed = (cents / 100).toFixed(2);
  return fixed === "-0.00" ? "0.00" : fixed;
}

function personName(p: ExportPersonRow | undefined): string | null {
  if (!p) return null;
  return p.name?.trim() || (p.username ? `@${p.username}` : null);
}

/** Map every user id / participant id in a tab onto the participant who now holds the balance. */
function buildLedger(rows: TabRows, tabId: string, people: Map<string, ExportPersonRow>): Ledger {
  const participants = rows.participants.filter((p) => p.tabId === tabId);
  const byId = new Map(participants.map((p) => [p.id, p]));
  /** Follow placeholder merges to the participant who holds the balance now. */
  const activeOf = (id: string): Participant | undefined => {
    let p = byId.get(id);
    for (let hops = 0; p?.mergedIntoParticipantId && hops < 10; hops++) {
      p = byId.get(p.mergedIntoParticipantId) ?? p;
    }
    return p;
  };
  const byUser = new Map<string, string>();
  for (const p of participants) {
    if (p.kind === "member" && p.userId && !p.mergedIntoParticipantId) byUser.set(p.userId, p.id);
  }

  const resolve = (ref: { participantId?: string | null; userId?: string | null }) => {
    if (ref.participantId) return activeOf(ref.participantId)?.id ?? ref.participantId;
    if (ref.userId) return byUser.get(ref.userId) ?? `user:${ref.userId}`;
    return null;
  };

  const nameOf = (id: string | null): string => {
    if (!id) return "Unknown";
    if (id.startsWith("user:")) return personName(people.get(id.slice(5))) ?? "Former member";
    const p = byId.get(id);
    if (!p) return "Unknown";
    const fromUser = p.userId ? personName(people.get(p.userId)) : null;
    return p.kind === "member" ? (fromUser ?? p.displayName) : p.displayName;
  };

  // Columns: current members and placeholders, plus anyone in the ledger who has since left.
  const ids: string[] = participants.filter((p) => !p.mergedIntoParticipantId).map((p) => p.id);
  const seen = new Set(ids);
  const add = (id: string | null) => {
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  };
  // Members who have no ledger row yet still get a column.
  for (const m of rows.members.filter((x) => x.tabId === tabId)) add(resolve({ userId: m.userId }));
  for (const e of rows.expenses.filter((x) => x.tabId === tabId)) {
    add(resolve({ participantId: e.paidByParticipantId, userId: e.paidById }));
  }
  const expenseIds = new Set(rows.expenses.filter((x) => x.tabId === tabId).map((e) => e.id));
  for (const s of rows.splits.filter((x) => expenseIds.has(x.expenseId))) {
    add(resolve({ participantId: s.participantId, userId: s.userId }));
  }
  for (const s of rows.settlements.filter((x) => x.tabId === tabId)) {
    add(resolve({ participantId: s.fromParticipantId, userId: s.fromUserId }));
    add(resolve({ participantId: s.toParticipantId, userId: s.toUserId }));
  }

  // Column headers must be unique for the importer to tell people apart.
  const used = new Map<string, number>();
  const columns = ids.map((participantId) => {
    const base = nameOf(participantId);
    const n = (used.get(base.toLowerCase()) ?? 0) + 1;
    used.set(base.toLowerCase(), n);
    return { participantId, header: n === 1 ? base : `${base} (${n})` };
  });

  return { columns, resolve, nameOf };
}

type LedgerEntry = {
  date: Date;
  description: string;
  category: string;
  costCents: number;
  /** Paid minus owed, per participant, in cents. */
  net: Map<string, number>;
};

function ledgerEntries(rows: TabRows, tabId: string, ledger: Ledger): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  const splitsByExpense = new Map<string, TabRows["splits"]>();
  for (const s of rows.splits) {
    const list = splitsByExpense.get(s.expenseId) ?? [];
    list.push(s);
    splitsByExpense.set(s.expenseId, list);
  }

  for (const e of rows.expenses) {
    if (e.tabId !== tabId || e.deletedAt) continue;
    const net = new Map<string, number>();
    const bump = (id: string | null, cents: number) => {
      if (id) net.set(id, (net.get(id) ?? 0) + cents);
    };
    const costCents = toCents(e.amount);
    bump(ledger.resolve({ participantId: e.paidByParticipantId, userId: e.paidById }), costCents);
    for (const s of splitsByExpense.get(e.id) ?? []) {
      bump(ledger.resolve({ participantId: s.participantId, userId: s.userId }), -toCents(s.amount));
    }
    entries.push({ date: e.expenseDate, description: e.description, category: "General", costCents, net });
  }

  for (const s of rows.settlements) {
    if (s.tabId !== tabId) continue;
    const from = ledger.resolve({ participantId: s.fromParticipantId, userId: s.fromUserId });
    const to = ledger.resolve({ participantId: s.toParticipantId, userId: s.toUserId });
    const cents = toCents(s.amount);
    const net = new Map<string, number>();
    if (from) net.set(from, cents);
    if (to) net.set(to, (net.get(to) ?? 0) - cents);
    entries.push({
      date: s.settlementDate,
      description: `${ledger.nameOf(from)} paid ${ledger.nameOf(to)}`,
      category: "Payment",
      costCents: cents,
      net,
    });
  }

  return entries.sort((a, b) => a.date.getTime() - b.date.getTime());
}

function balancesFor(entries: LedgerEntry[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const entry of entries) {
    for (const [id, cents] of entry.net) totals.set(id, (totals.get(id) ?? 0) + cents);
  }
  return totals;
}

/** Quote a CSV cell when needed. */
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Text written by people (descriptions, names) can't start a spreadsheet
 * formula when the file is opened in Excel, Numbers or Sheets.
 */
function csvText(value: string): string {
  return csvCell(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);
}

function formatDay(date: Date, timezone: string | null | undefined): string {
  const dt = DateTime.fromJSDate(date, { zone: timezone || "UTC" });
  return (dt.isValid ? dt : DateTime.fromJSDate(date, { zone: "UTC" })).toFormat("yyyy-MM-dd");
}

/** One tab as a Splitwise-style CSV: one row per expense or payment, one column per person. */
export function buildTabCsv(
  rows: TabRows,
  tabId: string,
  people: ExportPersonRow[],
  timezone?: string | null,
): string {
  const tab = rows.tabs.find((t) => t.id === tabId);
  const currency = tab?.currency ?? "USD";
  const ledger = buildLedger(rows, tabId, new Map(people.map((p) => [p.id, p])));
  const entries = ledgerEntries(rows, tabId, ledger);
  const totals = balancesFor(entries);

  const lines = [
    ["Date", "Description", "Category", "Cost", "Currency", ...ledger.columns.map((c) => csvText(c.header))].join(","),
  ];
  for (const entry of entries) {
    lines.push(
      [
        formatDay(entry.date, timezone),
        csvText(entry.description),
        entry.category,
        money(entry.costCents),
        currency,
        ...ledger.columns.map((c) => money(entry.net.get(c.participantId) ?? 0)),
      ].join(","),
    );
  }
  lines.push("");
  lines.push(
    ["", "Total balance", "", "", currency, ...ledger.columns.map((c) => money(totals.get(c.participantId) ?? 0))].join(","),
  );
  return `${lines.join("\r\n")}\r\n`;
}

function tabTitle(
  rows: TabRows,
  tabId: string,
  ownerUserId: string,
  people: Map<string, ExportPersonRow>,
): string {
  const tab = rows.tabs.find((t) => t.id === tabId);
  if (!tab) return "Tab";
  if (!tab.isDirect) return tab.name;
  const other = rows.members.find((m) => m.tabId === tabId && m.userId !== ownerUserId);
  return `Friend - ${(other && personName(people.get(other.userId))) ?? "Unknown"}`;
}

function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || "Tab";
}

/** The full JSON document. Money stays as decimal strings ("12.50") so nothing is lost to rounding. */
export function buildExportDocument(rows: UserExportRows, exportedAt: Date = new Date()) {
  const people = new Map(rows.people.map((p) => [p.id, p]));
  const self: ExportPersonRow = {
    id: rows.profile.id,
    name: rows.profile.name,
    username: rows.profile.username,
  };
  people.set(self.id, self);
  const userRef = (id: string | null) =>
    id ? { userId: id, name: personName(people.get(id)) } : null;
  const roleByTab = new Map(rows.memberships.map((m) => [m.tabId, m.role]));
  const source = (r: { source: string | null; sourceClientName: string | null }) =>
    r.source ? { via: r.source, appName: r.sourceClientName } : { via: "app", appName: null };

  const tabs = rows.tabs.map((tab) => {
    const ledger = buildLedger(rows, tab.id, people);
    const ref = (participantId?: string | null, userId?: string | null) => {
      const id = ledger.resolve({ participantId, userId });
      return id ? { participantId: id, name: ledger.nameOf(id) } : null;
    };
    const totals = balancesFor(ledgerEntries(rows, tab.id, ledger));
    const expenses = rows.expenses.filter((e) => e.tabId === tab.id);

    return {
      id: tab.id,
      name: tabTitle(rows, tab.id, rows.profile.id, people),
      type: tab.isDirect ? "friend" : "group",
      currency: tab.currency,
      createdAt: tab.createdAt,
      yourRole: roleByTab.get(tab.id) ?? "member",
      members: rows.members
        .filter((m) => m.tabId === tab.id)
        .map((m) => ({ ...userRef(m.userId), role: m.role })),
      participants: rows.participants
        .filter((p) => p.tabId === tab.id)
        .map((p) => ({
          id: p.id,
          kind: p.kind,
          name: ledger.nameOf(p.id),
          userId: p.userId,
          mergedIntoParticipantId: p.mergedIntoParticipantId,
          mergedAt: p.mergedAt,
          createdAt: p.createdAt,
        })),
      balances: ledger.columns.map((c) => ({
        participantId: c.participantId,
        name: c.header,
        amount: money(totals.get(c.participantId) ?? 0),
      })),
      expenses: expenses.map((e) => ({
        id: e.id,
        description: e.description,
        date: e.expenseDate,
        amount: e.amount,
        currency: tab.currency,
        originalAmount: e.originalAmount,
        originalCurrency: e.currency,
        splitType: e.splitType,
        paidBy: ref(e.paidByParticipantId, e.paidById),
        splits: rows.splits
          .filter((s) => s.expenseId === e.id)
          .map((s) => ({ person: ref(s.participantId, s.userId), amount: s.amount, weight: s.weight })),
        reactions: rows.reactions
          .filter((r) => r.expenseId === e.id)
          .map((r) => ({ ...userRef(r.userId), emoji: r.emoji, createdAt: r.createdAt })),
        recurringRuleId: e.recurringRuleId,
        addedVia: source(e),
        createdAt: e.createdAt,
        deletedAt: e.deletedAt,
      })),
      settlements: rows.settlements
        .filter((s) => s.tabId === tab.id)
        .map((s) => ({
          id: s.id,
          date: s.settlementDate,
          from: ref(s.fromParticipantId, s.fromUserId),
          to: ref(s.toParticipantId, s.toUserId),
          amount: s.amount,
          currency: tab.currency,
          originalAmount: s.originalAmount,
          originalCurrency: s.currency,
          addedVia: source(s),
          createdAt: s.createdAt,
        })),
      recurringExpenses: rows.recurringRules
        .filter((r) => r.tabId === tab.id)
        .map((r) => ({
          id: r.id,
          owner: userRef(r.ownerUserId),
          status: r.status,
          schedule: r.schedule,
          template: r.template,
          startsOn: r.startsOn,
          endsOn: r.endsOn,
          maxCount: r.maxCount,
          postedCount: r.postedCount,
          nextDue: r.nextDueKey,
          pausedAt: r.pausedAt,
          addedVia: source(r),
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        })),
      history: {
        expenses: rows.expenseHistory
          .filter((a) => a.tabId === tab.id)
          .map((a) => ({
            id: a.id,
            expenseId: a.expenseId,
            action: a.action,
            by: userRef(a.performedById),
            via: source(a),
            at: a.performedAt,
            changes: a.changes,
          })),
        settlements: rows.settlementHistory
          .filter((a) => a.tabId === tab.id)
          .map((a) => ({
            id: a.id,
            settlementId: a.settlementId,
            action: a.action,
            by: userRef(a.performedById),
            via: source(a),
            at: a.performedAt,
            changes: a.changes,
          })),
        events: rows.events
          .filter((ev) => ev.tabId === tab.id)
          .map((ev) => ({
            id: ev.id,
            type: ev.type,
            by: userRef(ev.performedByUserId),
            at: ev.createdAt,
            details: ev.payload,
          })),
      },
    };
  });

  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt,
    exportedFrom: "Tab It",
    account: {
      ...rows.profile,
      preferences: rows.preferences,
      signInMethods: rows.signInMethods,
      sessions: rows.sessions,
      notificationDevices: rows.devices,
      connectedApps: rows.connectedApps.map((a) => ({
        name: a.name,
        clientId: a.clientId,
        website: a.uri,
        scopes: a.scopes,
        connectedAt: a.connectedAt,
        lastAuthorizedAt: a.lastAuthorizedAt,
      })),
      aiUsage: rows.aiUsage,
    },
    friendRequests: rows.friendRequests.map((f) => ({
      id: f.id,
      direction: f.fromUserId === rows.profile.id ? "sent" : "received",
      otherPerson: userRef(f.fromUserId === rows.profile.id ? f.toUserId : f.fromUserId),
      status: f.status,
      createdAt: f.createdAt,
    })),
    people: [...people.values()]
      .filter((p) => p.id !== self.id)
      .map((p) => ({ userId: p.id, name: p.name, username: p.username })),
    tabs,
  };
}

const README = `Your Tab It data
================

This archive holds everything you can see in Tab It, exported on {{date}}.

tabit-data.json
  The complete export: your account, preferences, sign-in methods, sessions,
  connected AI apps, friend requests, and every tab you belong to with its
  people, expenses (including deleted ones), splits, payments, recurring
  expenses and full edit history. Amounts are decimal strings in each tab's
  currency; "originalAmount" and "originalCurrency" are what was entered.
  Other people appear by name and username only, never their email address.

profile-picture.jpg
  Your profile picture, if you have set one.

tabs/*.csv
  One spreadsheet per tab, in the same layout as a Splitwise export: one row
  per expense or payment, and one column per person showing what they paid
  minus what they owe. The last row is each person's balance. Deleted
  expenses are left out.

  To move a tab into another Tab It account or server, open the tab, go to
  Manage, choose "Import from Splitwise" and pick its CSV file.

Tab It is open source: https://github.com/incentyvise/tabit
`;

function uniquePath(dir: string, name: string, used: Set<string>): string {
  let path = `${dir}/${name}.csv`;
  for (let n = 2; used.has(path.toLowerCase()); n++) path = `${dir}/${name} (${n}).csv`;
  used.add(path.toLowerCase());
  return path;
}

/** Build the ZIP from loaded rows (pure, for tests). */
export function buildExportZip(rows: UserExportRows, exportedAt: Date = new Date()): Uint8Array {
  const doc = buildExportDocument(rows, exportedAt);
  const people = new Map(rows.people.map((p) => [p.id, p]));
  people.set(rows.profile.id, {
    id: rows.profile.id,
    name: rows.profile.name,
    username: rows.profile.username,
  });
  const peopleList = [...people.values()];

  const files: Record<string, Uint8Array> = {
    "README.txt": strToU8(README.replace("{{date}}", exportedAt.toISOString().slice(0, 10))),
    "tabit-data.json": strToU8(JSON.stringify(doc, null, 2)),
  };
  if (rows.picture) files["profile-picture.jpg"] = rows.picture;
  const used = new Set<string>();
  for (const tab of rows.tabs) {
    const title = safeFileName(tabTitle(rows, tab.id, rows.profile.id, people));
    files[uniquePath("tabs", title, used)] = strToU8(
      buildTabCsv(rows, tab.id, peopleList, rows.profile.timezone),
    );
  }
  return zipSync(files, { level: 6, mtime: exportedAt });
}

export function exportFileName(date: Date, ext: "zip" | "csv", label?: string): string {
  const day = date.toISOString().slice(0, 10);
  const slug = label
    ?.normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 40);
  return `tabit-${slug ? `${slug}-` : ""}${ext === "zip" ? "export-" : ""}${day}.${ext}`;
}

export const exportService = {
  /** The user's full export as a ZIP, or null when the user doesn't exist. */
  buildUserArchive: async (userId: string, now: Date = new Date()) => {
    const rows = await userExport.load(userId);
    if (!rows) return null;
    return { fileName: exportFileName(now, "zip"), body: buildExportZip(rows, now) };
  },

  /** One tab's CSV, or null when the user isn't a member of the tab. */
  buildTabCsv: async (userId: string, tabId: string, now: Date = new Date()) => {
    const rows = await userExport.loadTab(userId, tabId);
    if (!rows) return null;
    const people = new Map(rows.people.map((p) => [p.id, p]));
    const title = tabTitle(rows, tabId, userId, people);
    return {
      fileName: exportFileName(now, "csv", title),
      body: buildTabCsv(rows, tabId, rows.people, rows.timezone),
    };
  },
};
