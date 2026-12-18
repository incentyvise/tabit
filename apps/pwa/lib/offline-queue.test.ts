import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ActionOutcome } from "./offline-queue";

// In-memory stand-in for IndexedDB.
const memory = new Map<string, unknown>();
vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  get: async (key: string) => memory.get(key),
  set: async (key: string, value: unknown) => {
    memory.set(key, structuredClone(value));
  },
  update: async (key: string, change: (old: unknown) => unknown) => {
    memory.set(key, structuredClone(change(memory.get(key))));
  },
}));

const queue = await import("./offline-queue");

const add = (requestId: string) =>
  queue.enqueue({ type: "accept_friend_request", payload: { requestId } });
const queued = async () => (await queue.getAll()).map((a) => a.payload.requestId);

beforeEach(() => {
  memory.clear();
  // No `window`: the service worker doesn't have one either.
  vi.unstubAllGlobals();
  vi.stubGlobal("indexedDB", {});
});

describe("offline queue", () => {
  test("drains in order and reports nothing left", async () => {
    await add("a");
    await add("b");
    const seen: unknown[] = [];
    const left = await queue.drainQueue(async (action) => {
      seen.push(action.payload.requestId);
      return "done";
    });
    expect(seen).toEqual(["a", "b"]);
    expect(left).toBe(0);
  });

  test("an action stays stored while it runs, so being killed loses nothing", async () => {
    await add("a");
    await queue.drainQueue(async () => {
      expect(await queued()).toEqual(["a"]);
      return "done";
    });
    expect(await queued()).toEqual([]);
  });

  test("gives up after three failures, even when they throw", async () => {
    await add("a");
    await add("b");
    const run = async (a: { payload: Record<string, unknown> }): Promise<ActionOutcome> => {
      if (a.payload.requestId === "b") return "done";
      throw new Error("boom");
    };
    expect(await queue.drainQueue(run)).toBe(1);
    expect(await queue.drainQueue(run)).toBe(1);
    expect(await queue.drainQueue(run)).toBe(0);
  });

  test("being offline stops the run and never counts as a failure", async () => {
    await add("a");
    await add("b");
    const run = vi.fn(async (): Promise<ActionOutcome> => "unreachable");
    for (let i = 0; i < 5; i++) expect(await queue.drainQueue(run)).toBe(2);
    expect(run).toHaveBeenCalledTimes(5);
    expect((await queue.getAll())[0]!.retries).toBe(0);
  });

  test("keeps an action added during a run", async () => {
    await add("a");
    await queue.drainQueue(async () => {
      await add("b");
      return "done";
    });
    expect(await queued()).toEqual(["b"]);
  });

  test("clear empties it", async () => {
    await add("a");
    await queue.clear();
    expect(await queued()).toEqual([]);
  });

  test("is a no-op without IndexedDB", async () => {
    vi.unstubAllGlobals();
    await add("z");
    expect(await queued()).toEqual([]);
  });

  test.each([
    [undefined, "unreachable"],
    [401, "unreachable"],
    [500, "failed"],
    [429, "failed"],
    [404, "done"],
    [400, "done"],
  ] as const)("status %s means %s", (status, outcome) => {
    expect(queue.outcomeForStatus(status)).toBe(outcome);
  });
});
