// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";

const api = vi.hoisted(() => ({ subscribe: vi.fn(), unsubscribe: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ api: { push: api } }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/lib/platform", () => ({ getPlatform: () => ({ inApp: false }) }));
vi.stubEnv("VITE_VAPID_PUBLIC_KEY", btoa("current"));

const push = await import("./push");

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
function subscription(endpoint: string, key = "current") {
  return {
    endpoint,
    options: { applicationServerKey: bytes(key) },
    toJSON: () => ({ endpoint }),
    unsubscribe: vi.fn(async () => {
      current = null;
      return true;
    }),
  };
}
let current: ReturnType<typeof subscription> | null;

beforeEach(() => {
  vi.clearAllMocks();
  api.subscribe.mockResolvedValue({ success: true });
  api.unsubscribe.mockResolvedValue({ success: true });
  const reg = {
    pushManager: {
      getSubscription: async () => current,
      subscribe: async () => (current = subscription("new")),
    },
  };
  Object.defineProperty(navigator, "serviceWorker", {
    value: { ready: Promise.resolve(reg), getRegistration: async () => reg },
    configurable: true,
  });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { permission: "granted" });
});

test("launch registers the existing subscription again", async () => {
  current = subscription("old");
  await push.syncPush();
  expect(api.subscribe.mock.calls).toEqual([[{ endpoint: "old" }]]);
  expect(api.unsubscribe).not.toHaveBeenCalled();
});

test("launch restores a subscription the browser dropped", async () => {
  current = null;
  await push.syncPush();
  expect(api.subscribe.mock.calls).toEqual([[{ endpoint: "new" }]]);
});

test("launch replaces a subscription made for another server key", async () => {
  current = subscription("old", "previous");
  await push.syncPush();
  expect(api.unsubscribe).toHaveBeenCalledWith("old");
  expect(api.subscribe.mock.calls).toEqual([[{ endpoint: "new" }]]);
});

test("without permission nothing happens", async () => {
  vi.stubGlobal("Notification", { permission: "default" });
  current = null;
  await push.syncPush();
  expect(api.subscribe).not.toHaveBeenCalled();
});

test("only the rejected device subscribes again", async () => {
  current = subscription("phone");
  await push.repairPush(["laptop"]);
  expect(api.subscribe).not.toHaveBeenCalled();
  await push.repairPush(["phone"]);
  expect(api.subscribe.mock.calls).toEqual([[{ endpoint: "new" }]]);
});

test("a refused registration is an error, not a success", async () => {
  current = subscription("old");
  api.subscribe.mockResolvedValue({ success: false, error: "nope" });
  await expect(push.syncPush()).rejects.toThrow("nope");
});

test("signing out drops the subscription even if the server can't be reached", async () => {
  const sub = (current = subscription("old"));
  api.unsubscribe.mockRejectedValue(new Error("offline"));
  await push.disconnectPush();
  expect(sub.unsubscribe).toHaveBeenCalled();
});
