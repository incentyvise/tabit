import { describe, it, expect, beforeEach, vi } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { ledgerSync, LedgerSyncError, tab, user } from "data";
import { createTabMcpServer } from "./server.js";

const ME = "u-me";

async function connect(scopes = ["tab:read"]) {
  const server = await createTabMcpServer({ userId: ME, clientId: "c1", clientName: "Budget app", scopes });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientT);
  return client;
}

type Result = {
  isError?: boolean;
  content: unknown;
  structuredContent?: unknown;
};
const text = (r: Result) => (r.content as Array<{ text: string }>).map((c) => c.text).join("\n");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(user.getById).mockResolvedValue({
    id: ME, name: "Parth", username: "parth", email: "me@x.test", defaultCurrency: "INR", timezone: "Asia/Kolkata",
  } as never);
});

describe("sync tools", () => {
  it("are available with tab:read alone and are read-only", async () => {
    const tools = (await (await connect(["tab:read"])).listTools()).tools;
    for (const name of ["get_tab_ledger", "get_changes", "get_expense_breakdown"]) {
      expect(tools.find((t) => t.name === name)?.annotations?.readOnlyHint).toBe(true);
    }
    const none = (await (await connect(["openid"])).listTools()).tools.map((t) => t.name);
    expect(none).not.toContain("get_changes");
  });

  it("get_tab_ledger passes the viewer's timezone and returns the ledger as structured JSON", async () => {
    const ledger = {
      tab: { id: "t1", name: "Goa trip", kind: "group", currency: "INR" },
      balance: "50.00",
      balanceAsOf: { date: "2026-12-01", amount: "-20.00" },
      cursor: "184233",
      items: [],
    };
    vi.mocked(ledgerSync.getTabLedger).mockResolvedValue(ledger as never);
    const client = await connect();
    const r = (await client.callTool({
      name: "get_tab_ledger",
      arguments: { tabId: "t1", from: "2026-12-01", limit: 50 },
    })) as Result;
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toEqual(ledger);
    expect(JSON.parse(text(r))).toEqual(ledger);
    expect(ledgerSync.getTabLedger).toHaveBeenCalledWith(
      expect.objectContaining({ userId: ME, tabId: "t1", from: "2026-12-01", limit: 50, timeZone: "Asia/Kolkata" }),
    );
  });

  it("rejects malformed dates and limits before touching data", async () => {
    const client = await connect();
    const bad = (await client.callTool({ name: "get_tab_ledger", arguments: { tabId: "t1", from: "12/01/2026" } })) as Result;
    expect(bad.isError).toBe(true);
    const big = (await client.callTool({ name: "get_changes", arguments: { limit: 501 } })) as Result;
    expect(big.isError).toBe(true);
    expect(ledgerSync.getTabLedger).not.toHaveBeenCalled();
    expect(ledgerSync.getChanges).not.toHaveBeenCalled();
  });

  it("get_changes returns the page and forwards arguments", async () => {
    const page = {
      changes: [
        { seq: "184240", tabId: "t1", entityType: "expense", entityId: "e1", state: "present", item: { type: "expense", id: "e1" } },
        { seq: "184241", tabId: "t1", entityType: "settlement", entityId: "s1", state: "deleted" },
        { seq: "184242", tabId: "t1", entityType: "expense", entityId: "e2", state: "not_involved" },
        { seq: "184243", tabId: "t2", entityType: "membership", entityId: "u-me", state: "left" },
      ],
      balances: { t1: "50.00" },
      nextCursor: "184243",
      hasMore: false,
    };
    vi.mocked(ledgerSync.getChanges).mockResolvedValue(page as never);
    const client = await connect();
    const r = (await client.callTool({
      name: "get_changes",
      arguments: { cursor: "184233", tabIds: ["t1"], limit: 10 },
    })) as Result;
    expect(r.structuredContent).toEqual(page);
    expect(ledgerSync.getChanges).toHaveBeenCalledWith({
      userId: ME, cursor: "184233", tabIds: ["t1"], limit: 10, timeZone: "Asia/Kolkata",
    });
  });

  it("maps cursor_expired to an error result with a machine-readable code", async () => {
    vi.mocked(ledgerSync.getChanges).mockRejectedValue(new LedgerSyncError("cursor_expired", "Too old"));
    const client = await connect();
    const r = (await client.callTool({ name: "get_changes", arguments: { cursor: "1" } })) as Result;
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toEqual({ error: { code: "cursor_expired", message: "Too old" } });
    expect(text(r)).toContain("cursor_expired");
  });

  it("get_expense_breakdown returns not_found as a coded error", async () => {
    vi.mocked(ledgerSync.getExpenseBreakdown).mockRejectedValue(new LedgerSyncError("not_found", "Expense not found."));
    const client = await connect();
    const r = (await client.callTool({ name: "get_expense_breakdown", arguments: { expenseId: "gone" } })) as Result;
    expect(r.isError).toBe(true);
    expect((r.structuredContent as { error: { code: string } }).error.code).toBe("not_found");
  });

  it("get_expense_breakdown returns the breakdown", async () => {
    const b = {
      description: "Dinner", date: "2026-12-12", total: "90.00", currency: "INR",
      tab: { id: "t1", name: "Goa trip" }, paidBy: { name: "You", isMe: true },
      shares: [{ name: "You", isMe: true, amount: "30.00" }, { name: "Sam", isMe: false, amount: "60.00" }],
    };
    vi.mocked(ledgerSync.getExpenseBreakdown).mockResolvedValue(b as never);
    const client = await connect();
    const r = (await client.callTool({ name: "get_expense_breakdown", arguments: { expenseId: "e1" } })) as Result;
    expect(r.structuredContent).toEqual(b);
  });
});

describe("list_tabs additions", () => {
  beforeEach(() => {
    vi.mocked(tab.getTabsForUser).mockResolvedValue([
      { id: "t-goa", name: "Goa Trip", currency: "INR", createdAt: new Date(), balance: 50, isSettled: false },
      { id: "t-flat", name: "Flat", currency: "JPY", createdAt: new Date(), balance: 0, isSettled: true },
    ] as never);
    vi.mocked(tab.getDirectTabsForUser).mockResolvedValue([
      { id: "t-sam", currency: "INR", createdAt: new Date(), balance: -250.5, expenseCount: 3, friend: { id: "u-sam", name: "Sam Lee", username: "samlee", email: "x" } },
    ] as never);
  });

  it("adds id, kind, balance and isSettled without removing existing fields", async () => {
    const client = await connect();
    const r = (await client.callTool({ name: "list_tabs", arguments: {} })) as Result;
    const rows = JSON.parse(text(r).split("\n").slice(1).join("\n"));
    expect(rows[0]).toMatchObject({
      tabId: "t-goa", id: "t-goa", name: "Goa Trip", kind: "group", currency: "INR",
      yourNet: 50, balance: "50.00", isSettled: false, everyoneSettled: false,
    });
    expect(rows[1]).toMatchObject({ id: "t-flat", balance: "0", isSettled: true });
    expect(rows).toHaveLength(2);
  });

  it("lists direct tabs only when asked", async () => {
    const client = await connect();
    const r = (await client.callTool({ name: "list_tabs", arguments: { includeDirect: true } })) as Result;
    const rows = JSON.parse(text(r).split("\n").slice(1).join("\n"));
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ id: "t-sam", kind: "direct", name: "Sam Lee", balance: "-250.50", isSettled: false });
  });
});
