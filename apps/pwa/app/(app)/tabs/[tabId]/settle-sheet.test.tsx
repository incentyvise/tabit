// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import type { DebtRow } from "@/lib/tab-debts";
import { queryKeys } from "@/lib/queries";
import type { TabView } from "./use-tab";

const mocks = vi.hoisted(() => ({ record: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ api: { settlements: { record: mocks.record } } }));
vi.mock("@/components/sheet", () => ({ Sheet: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/face", () => ({ Face: () => null }));
vi.mock("@/lib/navigation", () => ({ Link: ({ children }: { children: ReactNode }) => children }));

const { SettleSheet } = await import("./settle-sheet");

afterEach(cleanup);

const debt = (amount: number) =>
  ({
    from: { participantId: "p-me", userId: "me", user: {} },
    to: { participantId: "p-mei", userId: "mei", user: {} },
    amount,
  }) as unknown as DebtRow;
const view = {
  tab: { id: "t1" },
  currency: "USD",
  userId: "me",
  mentioned: (id: string) => ({ name: id, person: {} }),
} as unknown as TabView;

test("a paid debt is hidden until new balances are in, and shows again if there's a new one", async () => {
  mocks.record.mockResolvedValue({ success: true, settlementId: "s1" });
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(queryKeys.balances("t1"), [], { updatedAt: 1000 });
  client.setQueryData(queryKeys.friends, []);
  const ui = (mine: DebtRow[]) => (
    <QueryClientProvider client={client}>
      <SettleSheet sheet={{} as never} view={view} mine={mine} others={[]} />
    </QueryClientProvider>
  );
  const { rerender } = render(ui([debt(20)]));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "I’ve paid" })));
  expect(screen.getByText("Paid")).toBeTruthy();
  expect(screen.getByText("All settled up.")).toBeTruthy();

  await act(async () => {
    client.setQueryData(queryKeys.balances("t1"), [], { updatedAt: 2000 });
  });
  rerender(ui([debt(7)]));
  expect(screen.getByText(/1 payment clears this tab/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "I’ve paid" })).toBeTruthy();
});
