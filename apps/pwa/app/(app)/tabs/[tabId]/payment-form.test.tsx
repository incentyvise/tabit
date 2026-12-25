// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { stubLocalStorage } from "@/lib/test-storage";
import type { TabView } from "./use-tab";

vi.mock("@/lib/api-client", () => ({
  api: {
    expenses: { fxPreview: async () => ({ success: true, amountTab: 1, tabCurrency: "USD" }) },
    tabs: { getBalances: async () => ({ success: true, balances: [] }) },
  },
}));
vi.mock("@/components/sheet", () => ({ useSheet: () => ({ open: false, show: vi.fn() }) }));
vi.mock("@/components/screen", () => ({
  BackButton: () => null,
  Screen: ({ children, footer }: { children: ReactNode; footer: ReactNode }) => [children, footer],
  ScreenFooter: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/face", () => ({ Face: () => null }));
vi.mock("@/components/date-sheet", () => ({ DateSheet: () => null }));
vi.mock("@/components/person-sheet", () => ({ PersonSheet: () => null }));
vi.mock("@/components/currency-picker", () => ({
  CurrencyPicker: ({ onChange }: { onChange: (c: string) => void }) =>
    ["USD", "JPY"].map((c) => (
      <button key={c} onClick={() => onChange(c)}>{`pick ${c}`}</button>
    )),
}));
vi.mock("@/components/number-pad", () => ({
  AmountDisplay: () => null,
  NumberPad: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="amount" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const { PaymentForm } = await import("./payment-form");

beforeEach(() => stubLocalStorage());
afterEach(cleanup);

test("trying a currency without cents doesn't lose them", () => {
  const people = ["a", "b"].map((id) => ({ participantId: id, userId: id, name: id, person: {}, left: false }));
  const view = {
    tab: { id: "t1" },
    people,
    currency: "USD",
    userId: "a",
    findPerson: (id: string) => people.find((p) => p.participantId === id),
  } as unknown as TabView;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PaymentForm
        view={view}
        initial={{ fromParticipantId: "a", toParticipantId: "b", amount: "12.34", currency: "USD", date: new Date() }}
        backHref="/"
        saveLabel="Save"
        onSave={async () => null}
      />
    </QueryClientProvider>,
  );
  const amount = () => (screen.getByLabelText("amount") as HTMLInputElement).value;
  const pick = (c: string) => fireEvent.click(screen.getByText(`pick ${c}`));
  pick("JPY");
  expect(amount()).not.toContain(".");
  pick("USD");
  expect(amount()).toBe("12.34");

  pick("JPY");
  fireEvent.change(screen.getByLabelText("amount"), { target: { value: "50" } });
  pick("USD");
  expect(amount()).toMatch(/^50(\.00)?$/);
});
