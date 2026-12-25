import { call } from "@orpc/server";
import type { draftExpenseInputSchema } from "models";
import type { z } from "zod";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ME, TABS } from "../ai/eval/world.js";

const mocks = vi.hoisted(() => ({
  consumeRateLimit: vi.fn(),
  getPeopleForUserTabs: vi.fn(),
  recordAiUsage: vi.fn(),
  create: vi.fn(),
  generateText: vi.fn(),
}));

vi.mock("auth", () => ({ auth: { api: { getSession: async () => ({ user: { id: ME } }) } } }));
vi.mock("queue", () => ({ consumeRateLimit: mocks.consumeRateLimit }));
vi.mock("data", () => ({
  admin: { recordAiUsage: mocks.recordAiUsage },
  tab: {
    getPeopleForUserTabs: mocks.getPeopleForUserTabs,
    getDirectTabsForUser: vi.fn(async () => [{ id: "d-mei", friend: { id: "u-mei", name: "Mei", username: "mei" } }]),
    getTabsForUser: vi.fn(async () => []),
  },
  user: { getById: vi.fn(async () => ({ timezone: "UTC" })) },
}));
vi.mock("services", () => ({ expenseService: { create: mocks.create } }));
vi.mock("otel", () => ({
  log: vi.fn(),
  debug: vi.fn(),
  spanEvent: vi.fn(),
  setSpanAttributes: vi.fn(),
  SLOW_RPC_MS: 1e9,
  withSpan: (_n: string, _a: unknown, fn: (span: unknown) => unknown) => fn({ setAttribute: vi.fn() }),
}));
vi.mock("ai", async (original) => ({ ...(await original<typeof import("ai")>()), generateText: mocks.generateText }));

const { aiProcedures } = await import("./ai.js");
type DraftInput = z.input<typeof draftExpenseInputSchema>;
const context = { headers: new Headers() };
const draft = (input: DraftInput) => call(aiProcedures.draftExpense, input, { context });

const reading = {
  amount: 60, currencyText: null, currency: null, description: "dinner", date: null, futureDate: false,
  tab: null, userPaid: true, payer: null, payerShares: true, userShares: true, people: [{ name: "me", refs: ["P1"] }, { name: "Sam", refs: [] }], excluded: [],
  splitType: "equal", lines: [], orderUnclear: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  const counts = new Map<string, number>();
  mocks.consumeRateLimit.mockImplementation(async (key: string, limit: number) => {
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return { allowed: n <= limit, retryAfterSec: n <= limit ? 0 : 42 };
  });
  mocks.getPeopleForUserTabs.mockResolvedValue(TABS);
  mocks.recordAiUsage.mockResolvedValue(undefined);
  mocks.generateText.mockResolvedValue({ output: { expenses: [reading] }, usage: { inputTokens: 1, outputTokens: 1 } });
});

describe("draftExpense", () => {
  test("asks which Sam, and the answer costs no second AI call or allowance", async () => {
    const first = await draft({ text: "dinner 60 with Sam" });
    if (first.kind !== "question") throw new Error("expected a question");
    const second = await draft({
      text: "dinner 60 with Sam",
      parsed: first.parsed,
      answers: { [first.question.key]: "u-samok" },
    });
    expect(second).toMatchObject({ kind: "draft", drafts: [{ tabId: "d-samok", amount: 60, description: "Dinner" }] });
    expect(mocks.generateText).toHaveBeenCalledTimes(1);
    expect(mocks.consumeRateLimit).toHaveBeenCalledTimes(2);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  test("an archived tab is only used when it was picked", async () => {
    mocks.getPeopleForUserTabs.mockResolvedValue(TABS.map((t) => ({ ...t, archivedAt: new Date() })));
    await expect(draft({ text: "dinner 60 with Sam" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await draft({ text: "dinner 60 with Sam", tabId: "d-samok" })).toMatchObject({
      kind: "draft",
      drafts: [{ tabId: "d-samok" }],
    });
  });

  test("request 11 in a minute is refused before any work", async () => {
    for (let i = 0; i < 10; i++) await draft({ text: "dinner 60 with Sam" });
    await expect(draft({ text: "dinner 60 with Sam" })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: expect.stringContaining("42 seconds"),
    });
    expect(mocks.generateText).toHaveBeenCalledTimes(10);
    expect(mocks.getPeopleForUserTabs).toHaveBeenCalledTimes(10);
  });

  test("older versions of the app share the same limit", async () => {
    for (let i = 0; i < 10; i++) await draft({ text: "dinner 60 with Sam" });
    await expect(call(aiProcedures.addExpense, { text: "x" }, { context })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });

  test("the daily limit points to Manual", async () => {
    mocks.consumeRateLimit.mockImplementation(async (key: string) =>
      key.startsWith("ai:day") ? { allowed: false, retryAfterSec: 9 } : { allowed: true, retryAfterSec: 0 },
    );
    await expect(draft({ text: "x" })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: expect.stringContaining("Manual"),
    });
  });

  test("refuses text over 2,000 characters", async () => {
    await expect(draft({ text: "a".repeat(2001) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.generateText).not.toHaveBeenCalled();
  });

  test("text with no expense gets an example", async () => {
    mocks.generateText.mockResolvedValue({ output: { expenses: [] }, usage: {} });
    await expect(draft({ text: "hello" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("50 dinner with Sam"),
    });
  });

  test("only the payer named means everyone, not an error", async () => {
    mocks.generateText.mockResolvedValue({
      output: { expenses: [{ ...reading, people: [{ name: "me", refs: ["P1"] }] }] },
      usage: {},
    });
    const r = await draft({ text: "I paid 60 for dinner", tabId: "flat" });
    expect(r).toMatchObject({ kind: "draft", drafts: [{ participantIds: ["flat:me", "flat:mei", "flat:jordan"] }] });
  });

  test("the same in older versions of the app", async () => {
    mocks.generateText.mockResolvedValue({
      output: { tabId: "d-mei", amount: 60, description: "dinner", paidById: ME, participantIds: [ME], confidence: 1 },
      usage: {},
    });
    mocks.create.mockResolvedValue({ ok: true, data: { expenseId: "e1" } });
    await call(aiProcedures.addExpense, { text: "I paid 60 for dinner" }, { context }).catch(() => {});
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ participantIds: undefined }), ME);
  });

  test("the usage log says what was asked, without names", async () => {
    await draft({ text: "dinner 60 with Sam" });
    expect(mocks.recordAiUsage).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "success", errorMessage: "Asked for the people" }),
    );
  });

  test("a failing model is not blamed on the user", async () => {
    mocks.generateText.mockRejectedValue(new Error("quota: secret"));
    await expect(draft({ text: "dinner 60" })).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: expect.not.stringContaining("secret"),
    });
  });
});
