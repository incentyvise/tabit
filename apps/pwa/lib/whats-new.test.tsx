// @vitest-environment jsdom
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { announcedChanges } from "shared";
import { beforeEach, expect, test, vi } from "vitest";

const { api, session } = vi.hoisted(() => ({
  api: { preferences: { get: vi.fn(), update: vi.fn() } },
  session: { data: null as unknown, isPending: false },
}));
vi.mock("@/lib/api-client", () => ({ api }));
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession: () => session } }));

import { queryKeys } from "./queries";
import { formatChangelogDate, useWhatsNew } from "./whats-new";

const latest = announcedChanges()[0]!;

function render(preferences: object) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(queryKeys.preferences, preferences);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useWhatsNew(), { wrapper }).result;
}

beforeEach(() => {
  vi.clearAllMocks();
  api.preferences.update.mockResolvedValue({ success: true });
  session.data = { user: { id: "me", createdAt: new Date("2025-01-01") } };
});

test("shows the newest feature until it's marked as seen", async () => {
  const result = render({ changelogSeen: null });
  expect(result.current.unseen?.id).toBe(latest.id);

  await act(async () => result.current.markSeen());
  await waitFor(() => expect(result.current.unseen).toBeNull());
  expect(api.preferences.update).toHaveBeenCalledWith({ changelogSeen: latest.id });

  await act(async () => result.current.markSeen());
  expect(api.preferences.update).toHaveBeenCalledTimes(1);
});

test("waits for the server when the saved preferences are from an older version", () => {
  const result = render({});
  expect(result.current).toMatchObject({ unseen: null, loaded: false });
});

test("has nothing for someone signed out", () => {
  session.data = null;
  expect(render({}).current).toMatchObject({ unseen: null, loaded: true });
});

test("dates get a year only when it isn't this one", () => {
  const now = new Date("2026-12-31T12:00:00Z");
  expect(formatChangelogDate("2026-12-27", now)).toBe("27 December");
  expect(formatChangelogDate("2025-01-02", now)).toBe("2 January 2025");
});
