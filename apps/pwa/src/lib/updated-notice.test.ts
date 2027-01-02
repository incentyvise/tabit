// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { onAppUpdated, readBuild } from "./updated-notice";

let visibility: "visible" | "hidden";
let notify: ReturnType<typeof vi.fn<() => void>>;
let stops: Array<() => void>;

const open = (build: string) => stops.push(onAppUpdated(notify, build));

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  visibility = "visible";
  notify = vi.fn();
  stops = [];
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => {
  for (const stop of stops) stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a new device isn't told about an update", () => {
  open("a");
  expect(notify).not.toHaveBeenCalled();
});

test("a new build is announced once", () => {
  open("a");
  open("b");
  open("b");
  expect(notify).toHaveBeenCalledTimes(1);
});

test("an update in the background is announced when the app is back on screen", () => {
  open("a");
  visibility = "hidden";
  open("b");
  expect(notify).not.toHaveBeenCalled();
  visibility = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  document.dispatchEvent(new Event("visibilitychange"));
  expect(notify).toHaveBeenCalledTimes(1);
});

test("a change to a lazy file is a new build, though the entry file is the same", () => {
  const page = (chunk: string) => {
    document.head.innerHTML = `
      <script type="importmap">{"imports":{"/assets/a.js":"/assets/${chunk}.js"}}</script>
      <script type="module" src="/assets/index.js"></script>`;
    return readBuild();
  };
  expect(page("a-1")).toBe(page("a-1"));
  expect(page("a-1")).not.toBe(page("a-2"));
});
