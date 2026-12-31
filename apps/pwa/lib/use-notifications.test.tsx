// @vitest-environment jsdom
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { queryKeys } from "@/lib/queries";
import type { ConnectionState, RealtimePayload } from "@/src/lib/realtime-manager";

const stream = vi.hoisted(() => ({}) as {
  send: (payload: RealtimePayload) => void;
  setState: (state: ConnectionState) => void;
});
vi.mock("@/src/lib/realtime-manager", () => ({
  realtimeManager: {
    getState: () => "disconnected",
    connect: () => {},
    disconnect: () => {},
    addNotificationListener: (listener: (payload: RealtimePayload) => void) => {
      stream.send = listener;
      return () => {};
    },
    addStateListener: (listener: (state: ConnectionState) => void) => {
      stream.setState = listener;
      return () => {};
    },
  },
}));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/api", () => ({ api: {} }));
vi.mock("@/lib/push", () => ({ repairPush: vi.fn() }));

const { useNotifications } = await import("./use-notifications");

let qc: QueryClient;
const isStale = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated;

beforeEach(() => {
  qc = new QueryClient();
  for (const key of [queryKeys.picture("ana"), queryKeys.picture("bob"), queryKeys.tabs]) {
    qc.setQueryData(key, "saved");
  }
  renderHook(() => useNotifications(true), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    ),
  });
});

test("a changed picture is fetched again, and only that one", () => {
  stream.send({ type: "picture_changed", userId: "ana" });
  expect(isStale(queryKeys.picture("ana"))).toBe(true);
  expect(isStale(queryKeys.picture("bob"))).toBe(false);
  expect(isStale(queryKeys.tabs)).toBe(false);
});

test("opening the app checks the saved pictures", () => {
  stream.setState("connecting");
  expect(isStale(queryKeys.picture("ana"))).toBe(false);
  stream.setState("connected");
  expect(isStale(queryKeys.picture("ana"))).toBe(true);
  expect(isStale(queryKeys.picture("bob"))).toBe(true);
  expect(isStale(queryKeys.tabs)).toBe(false);
});
