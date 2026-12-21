import { describe, expect, it } from "vitest";
import { blocks, curl, deref, document, flatten, inline, operations, tags, webhookEvent } from "./openapi";

const op = (id: string) => operations.find((o) => o.id === id)!;

describe("OpenAPI reading", () => {
  it("lists every documented operation, each with a summary, tag and success example", () => {
    expect(operations.length).toBe(13);
    for (const o of operations) {
      expect(o.summary, o.id).toBeTruthy();
      expect(tags.some((t) => t.name === o.tag), o.id).toBe(true);
      const ok = o.responses.find((r) => r.status.startsWith("2"))!;
      if (ok.status !== "204") expect(ok.example, `${o.id} has no example`).toBeDefined();
    }
  });

  it("gives every operation but the public ones a scope", () => {
    for (const o of operations) expect(o.scope, o.id).toMatch(/^(tabs:read|expenses:read|webhooks:manage)$/);
  });

  it("flattens nested objects, arrays and nullable fields", () => {
    const rows = flatten(deref({ $ref: "#/components/schemas/Ledger" }));
    const byPath = Object.fromEntries(rows.map((r) => [r.path, r]));
    expect(byPath["balance"]).toMatchObject({ type: "string", required: true, nullable: false });
    expect(byPath["balanceAsOf"]).toMatchObject({ nullable: true });
    expect(byPath["balanceAsOf.amount"]).toBeDefined();
    expect(byPath["nextCursor"]).toMatchObject({ nullable: true });
    expect(byPath["tab.kind"]!.values).toEqual(["group", "direct"]);
  });

  it("labels the variants of a oneOf by their discriminator", () => {
    const rows = flatten({ $ref: "#/components/schemas/LedgerItem" });
    const variants = new Set(rows.map((r) => r.variant));
    expect(variants).toEqual(new Set(['type = "expense"', 'type = "settlement"']));
    expect(rows.find((r) => r.path === "total")?.variant).toBe('type = "expense"');
    expect(rows.find((r) => r.path === "amount")?.variant).toBe('type = "settlement"');
  });

  it("describes the webhook event", () => {
    expect(webhookEvent.rows.map((r) => r.path)).toEqual(
      expect.arrayContaining(["id", "type", "createdAt", "data", "data.tabId", "data.entityId", "data.version"]),
    );
  });

  it("builds runnable curl samples", () => {
    expect(curl(op("getTab"))).toBe(
      `curl "https://api.tabit.in/api/v1/tabs/tab_5Hj7cB2nQe" \\\n  -H "Authorization: Bearer $TAB_TOKEN"`,
    );
    expect(curl(op("batchGetExpenses"))).toContain(`-X POST "https://api.tabit.in/api/v1/expenses:batchGet"`);
    expect(curl(op("batchGetExpenses"))).toContain(`-d '{"ids":`);
    expect(curl(op("getTabLedger"))).toContain("?from=2026-12-01&limit=50");
    for (const o of operations) expect(curl(o), o.id).not.toMatch(/\{\w+\}/);
  });

  it("documents the errors every operation can return", () => {
    for (const o of operations) {
      const statuses = o.responses.map((r) => r.status);
      expect(statuses, o.id).toContain("401");
      expect(statuses, o.id).toContain("429");
    }
    expect(document.info.title).toBe("Tab API");
  });
});

describe("text", () => {
  it("renders inline Markdown and escapes the rest", () => {
    expect(inline("Use `a<b` and **this** [docs](/docs/api) <script>")).toBe(
      'Use <code>a&lt;b</code> and <strong>this</strong> <a href="/docs/api">docs</a> &lt;script&gt;',
    );
    expect(inline("[x](javascript:alert(1))")).not.toContain("<a");
  });

  it("renders paragraphs and lists", () => {
    expect(blocks("One.\nStill one.\n\n- a\n- `b`")).toBe("<p>One. Still one.</p><ul><li>a</li><li><code>b</code></li></ul>");
  });
});
