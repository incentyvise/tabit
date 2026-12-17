import type { DraftExpenseResult, ExpenseDraft } from "models";
import { extractExpenses } from "../extract.js";
import { AI_MODEL } from "../model.js";
import { resolveDrafts } from "../resolve.js";
import { EXAMPLES, type Example, type ExpectedDraft } from "./examples.js";
import { ME, NOW, TABS } from "./world.js";

/**
 * pnpm --filter rpc eval:ai [model] [only-texts-containing]
 * Needs OPENROUTER_API_KEY. Makes one paid call per example.
 */
const [model = AI_MODEL, only = ""] = process.argv.slice(2);

function wrong(d: ExpenseDraft, want: ExpectedDraft): string[] {
  const id = (p: string) => `${want.tab}:${p}`;
  const tab = TABS.find((t) => t.id === want.tab)!;
  const split = d.split.splitType === "equal"
    ? ["equal"]
    : [d.split.splitType, ...d.split.splits.map((s) => ("amount" in s ? s.amount : s.weight))];
  const checks: Array<[string, unknown, unknown]> = [
    ["tab", d.tabId, want.tab],
    ["amount", d.amount, want.amount],
    ["currency", d.currency, want.currency ?? tab.currency],
    ["date", d.date, want.date ?? "2026-12-17"],
    ["payer", d.payerParticipantId, id(want.payer ?? "me")],
    ["people", d.participantIds.join(), want.people.map(id).join()],
    ["split", split.join(), (want.split ?? ["equal"]).join()],
  ];
  return checks.filter(([, got, exp]) => got !== exp).map(([k, got, exp]) => `${k}: got ${got}, want ${exp}`);
}

function judge(e: Example, r: DraftExpenseResult | null): string[] {
  if ("nothing" in e) return r === null ? [] : ["found an expense"];
  if (r === null) return ["found no expense"];
  if ("asks" in e) {
    if (r.kind === "draft") return [`didn't ask about ${e.asks}`];
    return r.question.field === e.asks ? [] : [`asked about ${r.question.field}, not ${e.asks}`];
  }
  if (r.kind === "question") return [`asked: ${r.question.text}`];
  if (r.drafts.length !== e.drafts.length) return [`${r.drafts.length} expenses, want ${e.drafts.length}`];
  return r.drafts.flatMap((d, i) => wrong(d, e.drafts[i]!));
}

const examples = EXAMPLES.filter((e) => e.text.includes(only));
let passed = 0;
let silent = 0;
let tokens = 0;
for (const e of examples) {
  let problems: string[];
  let result: DraftExpenseResult | null = null;
  try {
    const { parsed, usage } = await extractExpenses(e.text, TABS, ME, "UTC", NOW, model);
    tokens += (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
    result = parsed.length > 0
      ? resolveDrafts(parsed, { userId: ME, tabs: TABS, defaultTabId: e.from, timeZone: "UTC", now: NOW, answers: {} })
      : null;
    problems = judge(e, result);
  } catch (err) {
    problems = [String(err)];
  }
  if (problems.length === 0) {
    passed++;
    continue;
  }
  const unflagged =
    result?.kind === "draft" &&
    problems.some((p) => p.startsWith("amount")) &&
    result.drafts.every((d) => d.warnings.length === 0);
  if (unflagged) silent++;
  console.log(`${unflagged ? "WRONG AMOUNT" : "miss"}  ${e.text}\n      ${problems.join("\n      ")}`);
}
const pct = Math.round((passed / examples.length) * 1000) / 10;
console.log(`\n${model}: ${passed}/${examples.length} (${pct}%), ${silent} wrong amounts with no warning, ${tokens} tokens`);
process.exit(pct >= 95 && silent === 0 ? 0 : 1);
