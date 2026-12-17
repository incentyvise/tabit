import type { DraftExpenseResult, ExpenseDraft } from "models";
import { extractExpenses } from "../extract.js";
import { AI_MODEL } from "../model.js";
import { resolveDrafts } from "../resolve.js";
import { EXAMPLES, FRESH_EXAMPLES, type Example, type ExpectedDraft } from "./examples.js";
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

const examples = [...EXAMPLES, ...FRESH_EXAMPLES].filter((e) => e.text.includes(only));
let passed = 0;
let freshPassed = 0;
let silent = 0;
let tokens = 0;
let cost = 0;
const times: number[] = [];
const hosts = new Map<string, number>();

async function check(e: Example) {
  let problems: string[];
  let result: DraftExpenseResult | null = null;
  try {
    const startedAt = performance.now();
    const { parsed, usage, host = "?", cost: paid = 0 } = await extractExpenses(e.text, TABS, ME, "UTC", NOW, model);
    times.push(performance.now() - startedAt);
    cost += paid;
    hosts.set(host, (hosts.get(host) ?? 0) + 1);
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
    if (FRESH_EXAMPLES.includes(e)) freshPassed++;
    return;
  }
  const unflagged =
    result?.kind === "draft" &&
    problems.some((p) => p.startsWith("amount")) &&
    result.drafts.every((d) => d.warnings.length === 0);
  if (unflagged) silent++;
  console.log(`${unflagged ? "WRONG AMOUNT" : "miss"}${FRESH_EXAMPLES.includes(e) ? " (fresh)" : ""}  ${e.text}\n      ${problems.join("\n      ")}`);
}

for (let i = 0; i < examples.length; i += 4) await Promise.all(examples.slice(i, i + 4).map(check));

const pct = Math.round((passed / examples.length) * 1000) / 10;
console.log(`\n${model}: ${passed}/${examples.length} (${pct}%), ${silent} wrong amounts with no warning, ${tokens} tokens`);
times.sort((a, b) => a - b);
const at = (q: number) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * q))] ?? 0);
const fresh = examples.filter((e) => FRESH_EXAMPLES.includes(e)).length;
console.log(`tuned on: ${passed - freshPassed}/${examples.length - fresh}, fresh: ${freshPassed}/${fresh}`);
console.log(`half within ${at(0.5)}ms, 95% within ${at(0.95)}ms, $${((cost / (times.length || 1)) * 1000).toFixed(3)} per 1,000 entries`);
console.log(`hosts: ${[...hosts].map(([h, n]) => `${h} ${n}`).join(", ")}`);
process.exit(pct >= 95 && silent === 0 ? 0 : 1);
