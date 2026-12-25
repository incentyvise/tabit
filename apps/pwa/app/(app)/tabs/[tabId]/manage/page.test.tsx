// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  setArchived: vi.fn(async () => ({ success: true })),
  balances: [] as Array<{ amount: number }>,
  tab: {} as Record<string, unknown>,
}));

vi.mock("@/lib/api-client", () => ({ api: { tabs: { setArchived: mocks.setArchived } } }));
vi.mock("@/lib/queries", () => ({
  balancesQuery: (tabId: string) => ({
    queryKey: ["balances", tabId],
    queryFn: async () => mocks.balances,
  }),
}));
vi.mock("@/lib/navigation", () => ({
  useParams: () => ({ tabId: "t1" }),
  Link: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/data-export", () => ({ downloadExport: vi.fn() }));
vi.mock("@/components/sheet", () => ({ useSheet: () => ({ open: false, show: vi.fn() }) }));
vi.mock("@/components/currency-picker", () => ({ CurrencyPicker: () => null }));
vi.mock("@/components/face", () => ({ FaceGroup: () => null }));
vi.mock("../tab-screen", () => ({
  TabScreen: ({ view, children }: { view: { tab: unknown }; children: (tab: unknown) => ReactNode }) =>
    children(view.tab),
}));
vi.mock("../use-tab", () => ({
  useTab: () => ({ tab: mocks.tab, userId: "me", currency: "USD", title: "Trip", current: [], others: [] }),
}));

const { TabManagePage } = await import("./page");

const show = (tab: Record<string, unknown> = {}, role = "owner") => {
  mocks.tab = { name: "Trip", isDirect: false, archivedAt: null, members: [{ userId: "me", role }], ...tab };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TabManagePage />
    </QueryClientProvider>,
  );
};
const button = (name: RegExp) => screen.queryByRole<HTMLButtonElement>("button", { name });

beforeEach(() => {
  mocks.setArchived.mockClear();
  mocks.balances = [];
});
afterEach(cleanup);

test("an owner archives a settled tab", async () => {
  show();
  await waitFor(() => expect(button(/^Archive tab/)!.disabled).toBe(false));
  fireEvent.click(button(/^Archive tab/)!);
  await waitFor(() => expect(mocks.setArchived).toHaveBeenCalledWith("t1", true));
});

test("not while someone owes something", async () => {
  mocks.balances = [{ amount: 5 }, { amount: -5 }];
  show();
  await screen.findByText("Everyone has to be settled up first");
  expect(button(/^Archive tab/)!.disabled).toBe(true);
});

test("an archived tab can be brought back", async () => {
  show({ archivedAt: new Date() });
  fireEvent.click(button(/^Unarchive tab/)!);
  await waitFor(() => expect(mocks.setArchived).toHaveBeenCalledWith("t1", false));
});

test("only for the owner of a group", () => {
  show({}, "member");
  expect(button(/archive tab/i)).toBeNull();
  cleanup();
  show({ isDirect: true });
  expect(button(/archive tab/i)).toBeNull();
});
