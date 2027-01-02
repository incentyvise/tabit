import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { stallTimeout } from "./stall-timeout";

const MINUTE = 60_000;
let plugin: ReturnType<typeof stallTimeout>;

beforeEach(() => {
  vi.useFakeTimers();
  plugin = stallTimeout(MINUTE);
});
afterEach(() => vi.useRealTimers());

/** A download whose data arrives when the test says so. */
async function download(eventType = "install") {
  const state = {};
  const event = { type: eventType } as ExtendableEvent;
  const request = (await plugin.requestWillFetch!({
    request: new Request("https://app.example/assets/a.js"),
    event,
    state,
  } as never)) as Request;
  let body!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(new ReadableStream({ start: (c) => void (body = c) }));
  return {
    aborted: () => request.signal.aborted,
    respond: () => plugin.fetchDidSucceed!({ request, response, event, state } as never),
    receive: () => body.enqueue(new Uint8Array(1)),
    finish: () => body.close(),
    fail: () => plugin.fetchDidFail!({ request, event, state } as never),
  };
}

test("a download that never answers is aborted", async () => {
  const stuck = await download();
  await vi.advanceTimersByTimeAsync(MINUTE - 1);
  expect(stuck.aborted()).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(stuck.aborted()).toBe(true);
});

test("a slow one is not, however long it takes, until it stops", async () => {
  const slow = await download();
  expect(await slow.respond()).toBeInstanceOf(Response);
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(50_000);
    slow.receive();
  }
  await vi.advanceTimersByTimeAsync(50_000);
  expect(slow.aborted()).toBe(false);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(slow.aborted()).toBe(true);
});

test("a file waiting for its turn isn't aborted while others arrive", async () => {
  const waiting = await download();
  const arriving = await download();
  await arriving.respond();
  await vi.advanceTimersByTimeAsync(50_000);
  arriving.receive();
  await vi.advanceTimersByTimeAsync(50_000);
  arriving.finish();
  await vi.advanceTimersByTimeAsync(50_000);
  expect(waiting.aborted()).toBe(false);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(waiting.aborted()).toBe(true);
  expect(arriving.aborted()).toBe(false);
});

test("nothing is left running after the last download ends", async () => {
  const done = await download();
  await done.respond();
  done.finish();
  const failed = await download();
  await failed.fail();
  await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(0);
});

test("requests outside an install are left alone", async () => {
  await download("fetch");
  expect(vi.getTimerCount()).toBe(0);
});
