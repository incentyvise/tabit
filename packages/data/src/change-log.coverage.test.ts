import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

/**
 * Fails when a function that writes `expense`, `expense_split`, `settlement`
 * or `tab_participant` neither records a change-log row nor says why it does
 * not (`// change-log: exempt - <reason>`). New writers are covered by default.
 */
const dir = dirname(fileURLToPath(import.meta.url));
const WATCHED = /\.(insert|update|delete)\(\s*(expenseTable|expenseSplit|settlementTable|tabParticipantTable|tabParticipant|expense|settlement)\b/;
const UNIT_START = /^(?:export\s+)?(?:async\s+)?function\s|^ {2}[A-Za-z]+:\s*async\b|^const\s+\w+\s*=\s*async\b/;

function units(src: string): Array<{ start: number; text: string }> {
  const lines = src.split("\n");
  const out: Array<{ start: number; text: string }> = [];
  let cur: { start: number; lines: string[] } | null = null;
  lines.forEach((line, i) => {
    if (UNIT_START.test(line)) {
      if (cur) out.push({ start: cur.start, text: cur.lines.join("\n") });
      cur = { start: i + 1, lines: [] };
    }
    cur?.lines.push(line);
  });
  if (cur) out.push({ start: (cur as { start: number }).start, text: (cur as { lines: string[] }).lines.join("\n") });
  return out;
}

describe("change-log coverage", () => {
  const files = readdirSync(dir).filter(
    (f) => f.endsWith(".ts") && !f.includes(".test.") && f !== "change-log.ts",
  );

  test.each(files)("%s: every writer emits or is exempt", (file) => {
    const src = readFileSync(join(dir, file), "utf8");
    const offenders = units(src)
      .filter((u) => WATCHED.test(u.text.replace(/\n\s*/g, " ")))
      .filter((u) => !/recordChanges\(|change-log: exempt/.test(u.text))
      .map((u) => `${file}:${u.start}`);
    expect(offenders, "writers of watched tables must call recordChanges(tx, ...) in the same transaction").toEqual([]);
  });

  test("the scan sees the known writers (guards against a broken regex)", () => {
    const src = readFileSync(join(dir, "settlement.ts"), "utf8");
    expect(units(src).some((u) => WATCHED.test(u.text.replace(/\n\s*/g, " ")))).toBe(true);
  });

  test("membership and hard deletes are covered by database triggers", () => {
    const sql = readFileSync(join(dir, "../../db/drizzle/0027_change_feed_webhooks.sql"), "utf8");
    for (const t of ["change_log_tab_member_ins", "change_log_tab_member_del", "change_log_expense_del", "change_log_settlement_del"]) {
      expect(sql).toContain(t);
    }
  });
});
