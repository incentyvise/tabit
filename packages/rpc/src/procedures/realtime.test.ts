import { call } from "@orpc/server";
import { describe, expect, test, vi } from "vitest";

type Handlers = {
  onMessage: (m: { userId: string; payload: { type: string } }) => void;
  onReconnect: () => void;
};
const h = vi.hoisted(() => ({ handlers: null as Handlers | null, user: "u1" as string | null }));

vi.mock("auth", () => ({
  auth: { api: { getSession: async () => (h.user ? { user: { id: h.user } } : null) } },
}));
vi.mock("queue", () => ({
  listenRealtime: (handlers: Handlers) => {
    h.handlers = handlers;
    return { ready: Promise.resolve(), close: async () => {} };
  },
}));
vi.mock("otel", () => ({
  log: vi.fn(),
  debug: vi.fn(),
  spanEvent: vi.fn(),
  SLOW_RPC_MS: 1e9,
  withSpan: (_n: string, _a: unknown, fn: (span: unknown) => unknown) => fn({ setAttribute: vi.fn() }),
}));

const { realtimeProcedures, startRealtime } = await import("./realtime.js");
startRealtime();
const context = { headers: new Headers() };

async function open(user: string) {
  h.user = user;
  const controller = new AbortController();
  const stream = await call(realtimeProcedures.subscribe, undefined, { context, signal: controller.signal });
  const next = async () => (await stream.next()).value as { type: string };
  return { next, stop: () => controller.abort() };
}

describe("realtime.subscribe", () => {
  test("yields ready, then only the signed-in user's events", async () => {
    const a = await open("ua");
    expect(await a.next()).toEqual({ type: "ready" });
    h.handlers!.onMessage({ userId: "other", payload: { type: "poke" } });
    h.handlers!.onMessage({ userId: "ua", payload: { type: "expense_added" } });
    expect(await a.next()).toEqual({ type: "expense_added" });
    a.stop();
  });

  test("a listener reconnect asks open streams to resync", async () => {
    const a = await open("uc");
    expect(await a.next()).toEqual({ type: "ready" });
    h.handlers!.onReconnect();
    expect(await a.next()).toEqual({ type: "resync" });
    a.stop();
  });

  test("rejects signed-out callers", async () => {
    h.user = null;
    await expect(call(realtimeProcedures.subscribe, undefined, { context })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
