// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { trackEvent } = vi.hoisted(() => ({ trackEvent: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent }));

class Worker extends EventTarget {
  state = "installed";
  postMessage = vi.fn();
}
class Registration extends EventTarget {
  active: Worker | null = null;
  waiting: Worker | null = null;
  installing: Worker | null = null;
  update = vi.fn(async () => undefined);
}
class Container extends EventTarget {
  controller: Worker | null = new Worker();
  registration = new Registration();
  register = vi.fn(async () => this.registration);
  getRegistration = async () => this.registration;
}

const START = new Date("2026-12-18T12:00:00Z").getTime();
let sw: Container;
let reload: ReturnType<typeof vi.fn<() => void>>;
let navigate: () => void;
let visibility: "visible" | "hidden";
let online: boolean;
let guard: typeof import("@/lib/update-guard");
let mod: typeof import("./sw-update");
let listeners: Array<() => void>;

/** Each test gets a fresh page: the module keeps its state for the page's life. */
async function openApp(settle = 1_000) {
  mod = await import("./sw-update");
  guard = await import("@/lib/update-guard");
  mod.initServiceWorker({ onNavigation: (l) => (navigate = l), reload });
  await vi.advanceTimersByTimeAsync(settle);
}
function deploy() {
  const worker = new Worker();
  worker.state = "installing";
  sw.registration.installing = worker;
  sw.registration.dispatchEvent(new Event("updatefound"));
  worker.state = "installed";
  sw.registration.installing = null;
  sw.registration.waiting = worker;
  worker.dispatchEvent(new Event("statechange"));
  return worker;
}
function takeOver(worker: Worker) {
  sw.controller = worker;
  sw.registration.waiting = null;
  sw.dispatchEvent(new Event("controllerchange"));
}
function show(state: typeof visibility) {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
}
const touch = () => window.dispatchEvent(new Event("pointerdown"));

beforeEach(() => {
  vi.resetModules();
  trackEvent.mockClear();
  vi.useFakeTimers({ now: START });
  sessionStorage.clear();
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  document.body.innerHTML = "";
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  // Listeners outlive a test's module otherwise, and would act on the next one.
  listeners = [];
  for (const target of [window, document] as EventTarget[]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, "addEventListener").mockImplementation((type, fn, options) => {
      add(type, fn, options);
      listeners.push(() => target.removeEventListener(type, fn, options));
    });
  }
  sw = new Container();
  Object.defineProperty(navigator, "serviceWorker", { value: sw, configurable: true });
  reload = vi.fn();
});
afterEach(() => {
  for (const remove of listeners) remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a build waiting at launch is applied straight away, with one reload", async () => {
  const waiting = new Worker();
  sw.registration.waiting = waiting;
  await openApp();
  expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  // Only once the new worker is in charge, or the old build would load again.
  expect(reload).not.toHaveBeenCalled();
  takeOver(waiting);
  expect(reload).toHaveBeenCalledTimes(1);
});

test("an update found while the app is in use waits for the background", async () => {
  await openApp();
  touch();
  const build = deploy();
  expect(build.postMessage).not.toHaveBeenCalled();
  show("hidden");
  expect(build.postMessage).toHaveBeenCalled();
});

test("or for the next screen change, unless a toast is showing", async () => {
  await openApp();
  touch();
  const build = deploy();
  document.body.innerHTML = "<div data-sonner-toast></div>";
  navigate();
  expect(build.postMessage).not.toHaveBeenCalled();
  document.body.innerHTML = "";
  navigate();
  expect(build.postMessage).toHaveBeenCalled();
});

test("looking at a screen for a while is not a moment to reload", async () => {
  await openApp();
  vi.advanceTimersByTime(6_000);
  expect(deploy().postMessage).not.toHaveBeenCalled();
});

test("unsaved work is never reloaded away", async () => {
  await openApp();
  const release = guard.holdUpdates();
  const build = deploy();
  show("hidden");
  show("visible");
  navigate();
  expect(build.postMessage).not.toHaveBeenCalled();
  release();
  navigate();
  expect(build.postMessage).toHaveBeenCalled();
});

test("work started while the new build takes over is kept too", async () => {
  await openApp();
  const build = deploy();
  const release = guard.holdUpdates();
  takeOver(build);
  expect(reload).not.toHaveBeenCalled();
  release();
  navigate();
  expect(reload).toHaveBeenCalledTimes(1);
});

test("a window in use doesn't reload because another one updated", async () => {
  await openApp();
  touch();
  takeOver(new Worker());
  expect(reload).not.toHaveBeenCalled();
  show("hidden");
  expect(reload).toHaveBeenCalledTimes(1);
});

test("a takeover is never asked for during startup", async () => {
  const waiting = new Worker();
  sw.registration.waiting = waiting;
  await openApp(500);
  navigate();
  expect(waiting.postMessage).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(500);
  navigate();
  expect(waiting.postMessage).toHaveBeenCalledTimes(1);
});

test("no update check while the new build takes over: it can stall it", async () => {
  sw.registration.waiting = new Worker();
  await openApp();
  expect(sw.registration.update).not.toHaveBeenCalled();
  vi.advanceTimersByTime(6_000);
  window.dispatchEvent(new Event("focus"));
  expect(sw.registration.update).toHaveBeenCalledTimes(1);
});

test("a takeover that comes late doesn't reload an app in use", async () => {
  const waiting = new Worker();
  sw.registration.waiting = waiting;
  await openApp();
  touch();
  vi.advanceTimersByTime(20_000);
  takeOver(waiting);
  expect(reload).not.toHaveBeenCalled();
  navigate();
  expect(reload).toHaveBeenCalledTimes(1);
});

test("the first install doesn't reload", async () => {
  sw.controller = null;
  await openApp();
  takeOver(new Worker());
  expect(reload).not.toHaveBeenCalled();
});

test("after a hard refresh an update still reloads", async () => {
  sw.controller = null;
  sw.registration.active = new Worker();
  await openApp();
  takeOver(deploy());
  expect(reload).toHaveBeenCalledTimes(1);
});

test("resuming checks for an update, at most once a minute", async () => {
  await openApp();
  expect(sw.registration.update).toHaveBeenCalledTimes(1);
  show("visible");
  expect(sw.registration.update).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(61_000);
  show("visible");
  expect(sw.registration.update).toHaveBeenCalledTimes(2);
});

test("a broken page recovers despite unsaved work, but only once", async () => {
  await openApp();
  guard.holdUpdates();
  expect(await mod.recoverFromStaleBuild()).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(await mod.recoverFromStaleBuild()).toBe(false);
});

/** A download that ends in `state` after `seconds`. */
async function download(state: "installed" | "redundant", seconds: number) {
  const worker = new Worker();
  worker.state = "installing";
  sw.registration.installing = worker;
  sw.registration.dispatchEvent(new Event("updatefound"));
  await vi.advanceTimersByTimeAsync(seconds * 1_000);
  worker.state = state;
  sw.registration.installing = null;
  worker.dispatchEvent(new Event("statechange"));
}

test("reports how long an update took to download, but not the first install", async () => {
  await openApp();
  await download("installed", 4);
  expect(trackEvent).not.toHaveBeenCalled();
  sw.registration.active = new Worker();
  await download("installed", 4);
  expect(trackEvent.mock.calls).toEqual([["app_update_downloaded", { seconds: 4 }]]);
});

test("reports a failing download once, however often it is retried", async () => {
  await openApp();
  sw.registration.active = new Worker();
  await download("redundant", 2);
  await download("redundant", 2);
  expect(trackEvent.mock.calls).toEqual([["app_update_failed", { seconds: 2 }]]);
});

test("a failure is reported again a day later", async () => {
  await openApp();
  sw.registration.active = new Worker();
  await download("redundant", 2);
  await vi.advanceTimersByTimeAsync(25 * 60 * 60_000);
  await download("redundant", 2);
  expect(trackEvent).toHaveBeenCalledTimes(2);
});

test("a failure from losing the connection is reported once it is back", async () => {
  await openApp();
  sw.registration.active = new Worker();
  online = false;
  await download("redundant", 2);
  expect(trackEvent).not.toHaveBeenCalled();
  online = true;
  window.dispatchEvent(new Event("online"));
  expect(trackEvent.mock.calls).toEqual([["app_update_failed", { seconds: 2 }]]);
});

test("no duration when the app was in the background meanwhile", async () => {
  await openApp();
  sw.registration.active = new Worker();
  const done = download("installed", 60);
  show("hidden");
  show("visible");
  await done;
  expect(trackEvent.mock.calls).toEqual([["app_update_downloaded", {}]]);
});

test("two windows report one download once", async () => {
  await openApp();
  vi.resetModules();
  await openApp();
  sw.registration.active = new Worker();
  await download("installed", 4);
  expect(trackEvent).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1_000);
  await download("installed", 4);
  expect(trackEvent).toHaveBeenCalledTimes(2);
});

test("a build already downloading when the page opens is applied and reported", async () => {
  const build = new Worker();
  build.state = "installing";
  sw.registration.active = new Worker();
  sw.registration.installing = build;
  await openApp();
  // The browser may still announce it: that is the same download.
  sw.registration.dispatchEvent(new Event("updatefound"));
  build.state = "installed";
  sw.registration.installing = null;
  sw.registration.waiting = build;
  build.dispatchEvent(new Event("statechange"));
  expect(build.postMessage).toHaveBeenCalledTimes(1);
  expect(trackEvent.mock.calls).toEqual([["app_update_downloaded", {}]]);
});

test("a first visit loads its screen before the app is downloaded for offline", async () => {
  sw.controller = null;
  await openApp(500);
  expect(sw.register).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(500);
  expect(sw.register).toHaveBeenCalledTimes(1);
});
