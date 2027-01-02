import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Handled = { request: Request; params: { cacheKey: string } };

let active: number;
let most: number;
let started: Handled[];
let cached: Set<string>;
/** The URL whose download fails, if any. */
let broken: string | null;

beforeEach(() => {
  active = 0;
  most = 0;
  started = [];
  cached = new Set();
  broken = null;
  vi.stubGlobal("location", new URL("https://app.example/sw.js"));
  vi.stubGlobal("self", { addEventListener: vi.fn(), registration: { scope: "/" }, location });
});
afterEach(() => vi.unstubAllGlobals());

/** Runs an install where downloads only take time, and nothing is really cached. */
async function install(entries: Array<{ url: string; revision: string | null }>) {
  // Workbox reads `self` as it loads.
  const { ParallelPrecacheController } = await import("./parallel-precache");
  const controller = new ParallelPrecacheController();
  controller.addToCacheList(entries as never);
  controller.strategy.handleAll = ((options: Handled) => {
    const { cacheKey } = options.params;
    if (cached.has(cacheKey)) return [Promise.resolve(), Promise.resolve()];
    started.push(options);
    most = Math.max(most, ++active);
    const done = new Promise<void>((resolve, reject) =>
      setTimeout(() => {
        active--;
        if (options.request.url === broken) return reject(new Error("failed"));
        cached.add(cacheKey);
        resolve();
      }, options.request.url === broken ? 1 : 20),
    );
    return [done, done];
  }) as never;
  return controller.install({ waitUntil: (p: Promise<unknown>) => p.catch(() => {}) } as never);
}

const files = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    url: `https://app.example/assets/${i}.js`,
    revision: null,
  }));

test("downloads every file once, eight at a time", async () => {
  await install(files(30));
  expect(started).toHaveLength(30);
  expect(new Set(started.map((s) => s.request.url)).size).toBe(30);
  expect(most).toBe(8);
});

test("a failed file fails the install and stops the rest", async () => {
  broken = "https://app.example/assets/0.js";
  await expect(install(files(100))).rejects.toThrow("failed");
  expect(started).toHaveLength(8);
  // The ones already running are kept for the next try.
  expect(cached.size).toBe(7);
});

test("only files without a hash in their name skip the HTTP cache", async () => {
  await install([
    { url: "https://app.example/index.html", revision: "abc" },
    { url: "https://app.example/assets/a.js", revision: null },
  ]);
  expect(started.map((s) => s.request.cache)).toEqual(["reload", "default"]);
});
