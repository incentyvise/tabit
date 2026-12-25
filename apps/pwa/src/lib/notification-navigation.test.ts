// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { holdUpdates } from "@/lib/update-guard";
import { initNotificationNavigation, usePendingNavigation } from "./notification-navigation";

const navigate = vi.fn();
const answer = vi.fn();
let sw: EventTarget;
function tap(url: string) {
  const event = new MessageEvent("message", { data: { type: "NAVIGATE", url } });
  Object.defineProperty(event, "ports", { value: [{ postMessage: answer }] });
  sw.dispatchEvent(event);
}

beforeEach(() => {
  sw = new EventTarget();
  Object.defineProperty(navigator, "serviceWorker", { value: sw, configurable: true });
  initNotificationNavigation(navigate);
});
afterEach(() => {
  vi.clearAllMocks();
  usePendingNavigation.setState({ href: null });
});

test("goes there in the app and tells the worker so", () => {
  tap(`${location.origin}/tabs/1?x=2`);
  expect(navigate).toHaveBeenCalledWith("/tabs/1?x=2");
  expect(answer).toHaveBeenCalled();
});

test("asks first when something is unfinished", () => {
  const release = holdUpdates();
  tap(`${location.origin}/tabs/1`);
  expect(navigate).not.toHaveBeenCalled();
  expect(usePendingNavigation.getState().href).toBe("/tabs/1");
  release();
});

test("a kept draft doesn't hold it up", () => {
  const release = holdUpdates(true);
  tap(`${location.origin}/tabs/1`);
  expect(navigate).toHaveBeenCalledWith("/tabs/1");
  release();
});

test("asks when a draft isn't the only thing unfinished", () => {
  const releases = [holdUpdates(true), holdUpdates()];
  tap(`${location.origin}/tabs/1`);
  expect(navigate).not.toHaveBeenCalled();
  for (const release of releases) release();
});

test("never leaves the app", () => {
  tap("https://evil.test/tabs");
  expect(navigate).not.toHaveBeenCalled();
});
