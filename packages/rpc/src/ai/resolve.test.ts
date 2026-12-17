import type { AiMention, AiParsedExpense, DraftExpenseResult } from "models";
import { createExpenseSchema } from "models";
import { describe, expect, test } from "vitest";
import { ME, NOW, TABS } from "./eval/world.js";
import { resolveDrafts, type ResolveContext } from "./resolve.js";

const who = (name: string, ...ids: string[]): AiMention => ({ name, ids });
const me = who("me", ME);
const mei = who("Mei", "u-mei");
const samLee = who("Sam Lee", "u-samlee");
const priya = who("Priya", "goa:priya");
const goa = who("Goa Trip", "goa");
const flat = who("flat", "flat");

const parsed = (over: Partial<AiParsedExpense>): AiParsedExpense => ({
  amount: 60,
  currency: null,
  currencyText: null,
  description: "dinner",
  date: null,
  futureDate: false,
  tab: null,
  payer: null,
  people: [],
  excluded: [],
  splitType: "equal",
  lines: [],
  orderUnclear: false,
  ...over,
});

const run = (e: Partial<AiParsedExpense> | Partial<AiParsedExpense>[], ctx: Partial<ResolveContext> = {}) =>
  resolveDrafts([e].flat().map(parsed), {
    userId: ME,
    tabs: TABS,
    timeZone: "UTC",
    now: NOW,
    answers: {},
    ...ctx,
  });

function draftOf(r: DraftExpenseResult, i = 0) {
  if (r.kind !== "draft") throw new Error(`expected a draft, got: ${r.question.text}`);
  return r.drafts[i]!;
}
function questionOf(r: DraftExpenseResult) {
  if (r.kind !== "question") throw new Error("expected a question");
  return r.question;
}

describe("who", () => {
  test("two people called Sam: asks which, even when the model picked one", () => {
    const e = { people: [me, who("Sam", "u-samlee")] };
    const q = questionOf(run(e));
    expect(q).toMatchObject({ field: "people", text: "Which Sam do you mean?" });
    expect(q.options).toEqual([
      { id: "u-samlee", label: "Sam Lee (@samlee)" },
      { id: "u-samok", label: "Sam Okafor (@samok)" },
    ]);

    const d = draftOf(run(e, { answers: { [q.key]: "u-samok" } }));
    expect(d).toMatchObject({ tabId: "d-samok", participantIds: ["d-samok:me", "d-samok:samok"], warnings: [] });
  });

  test("the tab settles which Sam", () => {
    const d = draftOf(run({ tab: goa, people: [me, who("Sam", "u-samlee", "u-samok")] }));
    expect(d.participantIds).toEqual(["goa:me", "goa:samlee"]);
  });

  test("one friend: your tab with them, not a shared group", () => {
    expect(draftOf(run({ people: [me, mei] }))).toMatchObject({ tabId: "d-mei", tabName: "Mei Tanaka" });
  });

  test("ignores ids that aren't the user's", () => {
    const q = questionOf(run({ tab: flat, people: [me, who("Dan", "u-stranger")] }));
    expect(q.text).toBe("Who is Dan?");
    expect(q.options.map((o) => o.id)).toEqual(["u-mei", "u-jordan", "other"]);
    expect(questionOf(run({ tab: who("Secret", "t-stranger") })).options).toHaveLength(TABS.length);
  });

  test("someone else: everyone stays in, with a warning", () => {
    const e = { tab: flat, people: [me, who("Dan")] };
    const key = questionOf(run(e)).key;
    const d = draftOf(run(e, { answers: { [key]: "other" } }));
    expect(d.participantIds).toHaveLength(3);
    expect(d.warnings).toEqual(["Dan isn't in this tab.", "Check who's in the split."]);
  });

  test("an answer that isn't one of the user's people is ignored", () => {
    const e = { people: [me, who("Sam")] };
    const key = questionOf(run(e)).key;
    expect(run(e, { answers: { [key]: "u-stranger" } }).kind).toBe("question");
  });

  test("someone in another tab is left out, not swapped", () => {
    const d = draftOf(run({ tab: flat, people: [me, mei, who("Sam Okafor", "u-samok")] }));
    expect(d.participantIds).toEqual(["flat:me", "flat:mei"]);
    expect(d.warnings).toContain("Sam Okafor isn't in this tab.");
  });

  test("a named payer", () => {
    const d = draftOf(run({ tab: flat, payer: who("Jordan", "u-jordan") }));
    expect(d).toMatchObject({ payerParticipantId: "flat:jordan", participantIds: ["flat:me", "flat:mei", "flat:jordan"] });
  });

  test("a placeholder can pay and share", () => {
    const d = draftOf(run({ tab: goa, payer: priya, people: [me, priya] }));
    expect(d).toMatchObject({ payerParticipantId: "goa:priya", participantIds: ["goa:me", "goa:priya"] });
  });

  test("everyone except Mei", () => {
    expect(draftOf(run({ tab: flat, excluded: [mei] })).participantIds).toEqual(["flat:me", "flat:jordan"]);
  });

  test("points out when one person owes it all", () => {
    const d = draftOf(run({ people: [samLee] }));
    expect(d.participantIds).toEqual(["d-samlee:samlee"]);
    expect(d.warnings).toEqual(["Sam Lee owes the full amount. Check that's right."]);
  });
});

describe("which tab", () => {
  test("asks between two tabs the name fits", () => {
    const e = { tab: who("Goa", "goa") };
    const q = questionOf(run(e));
    expect(q).toMatchObject({ field: "tab", options: [{ id: "goa", label: "Goa Trip" }, { id: "goa24", label: "Goa Trip 2024" }] });
    expect(draftOf(run(e, { answers: { [q.key]: "goa24" } })).tabId).toBe("goa24");
  });

  test("a word from a group's name settles it, or narrows the question", () => {
    expect(draftOf(run({ tabHints: ["flat"] })).tabId).toBe("flat");
    expect(questionOf(run({ tabHints: ["goa", "goa24"] })).options.map((o) => o.id)).toEqual(["goa", "goa24"]);
  });

  test("a shared word like trip isn't a match", () => {
    expect(questionOf(run({ tab: who("Lisbon trip", "goa") })).field).toBe("tab");
  });

  test("the people settle which tab", () => {
    expect(draftOf(run({ tab: who("Goa", "goa", "goa24"), people: [me, mei] })).tabId).toBe("goa");
  });

  test("uses the tab the user came from, unless the text names another", () => {
    expect(draftOf(run({}, { defaultTabId: "flat" })).tabId).toBe("flat");
    expect(draftOf(run({ tab: goa }, { defaultTabId: "flat" })).tabId).toBe("goa");
    expect(draftOf(run({ people: [me, samLee] }, { defaultTabId: "flat" })).tabId).toBe("d-samlee");
    expect(questionOf(run({}, { defaultTabId: "t-stranger" })).field).toBe("tab");
  });

  test("one answer covers every expense that needs it", () => {
    const three = [{ amount: 20 }, { amount: 45 }, { amount: 30 }];
    const q = questionOf(run(three));
    const r = run(three, { answers: { [q.key]: "flat" } });
    expect(r.kind === "draft" && r.drafts.map((d) => [d.tabId, d.amount])).toEqual([["flat", 20], ["flat", 45], ["flat", 30]]);
  });

  test("a name nobody has, then a friend's tab, means that friend", () => {
    const e = { people: [me, who("May")] };
    const q = questionOf(run(e));
    expect(q.text).toBe("I couldn't find May. Which tab is this for?");
    expect(draftOf(run(e, { answers: { [q.key]: "d-mei" } })).participantIds).toEqual(["d-mei:me", "d-mei:mei"]);
  });
});

describe("how much", () => {
  test("asks when it's missing, and takes a typed answer", () => {
    const e = { amount: null, tab: flat };
    const q = questionOf(run(e));
    expect(q).toMatchObject({ field: "amount", text: 'How much was "dinner"?', options: [] });
    expect(draftOf(run(e, { answers: { [q.key]: "12.5" } })).amount).toBe(12.5);
  });

  test("stops after two questions and leaves the field blank", () => {
    const d = draftOf(run({ amount: null, tab: flat }, { answers: { a: "1", b: "2" } }));
    expect(d.amount).toBeNull();
    expect(d.warnings).toContain("Add the amount.");
  });

  test("a negative or tiny amount is not an amount", () => {
    expect(questionOf(run({ amount: -5, tab: flat })).field).toBe("amount");
    expect(questionOf(run({ amount: 0.001, tab: flat })).field).toBe("amount");
  });
});

describe("splits", () => {
  const lines = (...l: Array<[AiMention, number | null]>) => l.map(([person, value]) => ({ person, value }));

  test("I had 40 of the 100, Sam the rest", () => {
    const d = draftOf(run({ amount: 100, people: [me, samLee], splitType: "custom", lines: lines([me, 40], [samLee, null]) }));
    expect(d.split).toEqual({
      splitType: "custom",
      splits: [{ participantId: "d-samlee:me", amount: 40 }, { participantId: "d-samlee:samlee", amount: 60 }],
    });
    expect(d.warnings).toEqual([]);
  });

  test("the rest goes to the only other person, even unsaid", () => {
    const d = draftOf(run({ amount: 100, people: [samLee], splitType: "custom", lines: lines([me, 40]) }));
    expect(d.split).toMatchObject({ splits: [{ amount: 40 }, { amount: 60 }] });
  });

  test("the rest is shared without losing a cent", () => {
    const d = draftOf(
      run({ amount: 100, tab: flat, splitType: "custom", lines: lines([me, 33.33], [mei, null], [who("Jordan", "u-jordan"), null]) }),
    );
    expect(d.split).toMatchObject({ splits: [{ amount: 33.33 }, { amount: 33.33 }, { amount: 33.34 }] });
  });

  test("adds up the total when only the shares are given", () => {
    const d = draftOf(run({ amount: null, tab: goa, splitType: "custom", lines: lines([me, 40], [priya, 60]) }));
    expect(d.amount).toBe(100);
  });

  test("Priya 70%, me 30%, with a placeholder", () => {
    const d = draftOf(run({ tab: goa, splitType: "percent", lines: lines([priya, 70], [me, 30]) }));
    expect(d.split).toEqual({
      splitType: "percent",
      splits: [{ participantId: "goa:me", weight: 30 }, { participantId: "goa:priya", weight: 70 }],
    });
  });

  test("three times 33.33% is made to add up to 100", () => {
    const d = draftOf(run({ tab: flat, splitType: "percent", lines: lines([me, 33.33], [mei, 33.33], [who("Jordan"), 33.33]) }));
    if (d.split.splitType !== "percent") throw new Error("expected percent");
    expect(d.split.splits.map((s) => s.weight)).toEqual([33.34, 33.33, 33.33]);
  });

  test("Mei pays double: everyone else counts as one", () => {
    const d = draftOf(run({ tab: flat, splitType: "shares", lines: lines([mei, 2]) }));
    expect(d.split).toMatchObject({ splits: [{ weight: 1 }, { weight: 2 }, { weight: 1 }] });
  });

  test("one and a half shares become whole ones", () => {
    const d = draftOf(run({ tab: flat, people: [me, mei], splitType: "shares", lines: lines([mei, 1.5]) }));
    expect(d.split).toMatchObject({ splits: [{ weight: 2 }, { weight: 3 }] });
  });

  test.each([
    ["too much", "custom", 100, [[me, 80], [mei, 40]]],
    ["too little", "custom", 100, [[me, 20], [mei, 40]]],
    ["bad percentages", "percent", 100, [[me, 50], [mei, 60]]],
    ["nothing left", "custom", 100, [[me, 100], [mei, 20], [who("Jordan"), null]]],
    ["a negative share", "custom", 100, [[me, 120], [mei, -20]]],
    ["the same person twice", "percent", 100, [[me, 50], [me, 50]]],
  ] as const)("falls back to equal and says so: %s", (_why, splitType, amount, l) => {
    const d = draftOf(run({ amount, tab: flat, splitType, lines: lines(...(l as unknown as Array<[AiMention, number | null]>)) }));
    expect(d.split).toEqual({ splitType: "equal" });
    expect(d.participantIds).toHaveLength(3);
    expect(d.warnings[0]).toContain("split equally for now");
  });

  test("70/30 without names asks for a look", () => {
    const d = draftOf(run({ people: [me, samLee], splitType: "percent", orderUnclear: true, lines: lines([me, 70], [samLee, 30]) }));
    expect(d.warnings).toEqual(["Check who gets which share."]);
  });

  test("whatever the draft says, the expense schema accepts it", () => {
    for (const e of [
      parsed({ tab: flat, splitType: "percent", lines: lines([me, 33.33], [mei, 33.33], [who("Jordan"), 33.33]) }),
      parsed({ tab: flat, splitType: "shares", lines: lines([mei, 2]) }),
      parsed({ tab: flat, splitType: "custom", lines: lines([me, 10], [mei, null]) }),
    ]) {
      const d = draftOf(run(e));
      const splits = "splits" in d.split ? d.split.splits.map(({ participantId, ...l }) => ({ userId: participantId, ...l })) : undefined;
      expect(
        createExpenseSchema.safeParse({ ...d, paidByParticipantId: d.payerParticipantId, splitType: d.split.splitType, splits }).success,
      ).toBe(true);
    }
  });
});

describe("date, currency and description", () => {
  const of = (e: Partial<AiParsedExpense>, ctx?: Partial<ResolveContext>) => draftOf(run({ tab: flat, ...e }, ctx));

  test("today is the user's today", () => {
    const now = new Date("2026-12-17T20:00:00Z");
    expect(of({}, { now, timeZone: "Asia/Kolkata" }).date).toBe("2026-12-18");
    expect(of({}, { now, timeZone: "America/New_York" }).date).toBe("2026-12-17");
  });

  test("a future date needs the user to have said so", () => {
    expect(of({ date: "2026-12-16" })).toMatchObject({ date: "2026-12-16", warnings: [] });
    expect(of({ date: "2026-12-20", futureDate: true }).date).toBe("2026-12-20");
    expect(of({ date: "2026-12-20" })).toMatchObject({ date: "2026-12-17", warnings: ["Check the date."] });
    expect(of({ date: "2026-02-30" })).toMatchObject({ date: "2026-12-17", warnings: ["Check the date."] });
  });

  test.each([
    ["flat", null, null, "USD"],
    ["flat", "€", "EUR", "EUR"],
    ["flat", "yen", "JPY", "JPY"],
    ["d-mei", "$", "USD", "CAD"],
    ["d-mei", "dollars", "USD", "CAD"],
    ["d-mei", "US dollars", "USD", "USD"],
    ["goa", "rs", "PKR", "INR"],
    ["goa", "$", "USD", "USD"],
    ["flat", "R", "ZAR", "ZAR"],
    ["flat", "R10", null, "ZAR"],
    ["flat", "R", "R", "ZAR"],
    ["goa", "₹500", "USD", "INR"],
  ])("in %s, %s is %s: %s", (tabId, currencyText, currency, expected) => {
    const r = run({ currencyText, currency }, { defaultTabId: tabId });
    expect(draftOf(r)).toMatchObject({ currency: expected, warnings: [] });
  });

  test("an unknown currency is pointed out", () => {
    expect(of({ currencyText: "beads", currency: "ZZZ" })).toMatchObject({ currency: "USD", warnings: ["Check the currency."] });
  });

  test("keeps the capitals the user typed", () => {
    expect(of({ description: " BBQ  at  Mei's " }).description).toBe("BBQ at Mei's");
    expect(of({ description: "taxi" }).description).toBe("Taxi");
    expect(of({ description: null }).description).toBe("");
  });
});
