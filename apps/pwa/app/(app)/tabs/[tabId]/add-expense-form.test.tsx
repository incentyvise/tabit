// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SavedExpenseForm } from "@/lib/expense-form";
import { stubLocalStorage } from "@/lib/test-storage";
import type { TabPerson, TabView } from "./use-tab";

const mocks = vi.hoisted(() => ({ create: vi.fn(), fxPreview: vi.fn() }));
vi.mock("@/lib/api-client", () => ({
  api: {
    expenses: { create: mocks.create, fxPreview: mocks.fxPreview },
    preferences: { get: async () => ({ success: true, timezone: "UTC" }) },
  },
}));
vi.mock("@/components/sheet", async (original) => ({
  ...(await original<typeof import("@/components/sheet")>()),
  useSheet: () => ({ open: false, show: vi.fn(), swap: vi.fn(), close: vi.fn() }),
}));
vi.mock("@/components/face", () => ({ Face: () => null, FaceGroup: () => null }));

const { AddExpenseForm } = await import("./add-expense-form");

const person = (id: string, name: string, userId: string | null, left = false): TabPerson => ({
  participantId: id,
  userId,
  name,
  username: null,
  isMe: userId === "me",
  left,
  person: { id: userId ?? id, name, placeholder: !userId },
});
const people = [person("p-me", "You", "me"), person("p-mei", "Mei", "mei"), person("p-priya", "Priya", null)];
const viewOf = (list: TabPerson[]) =>
  ({
    tab: { id: "t1" },
    people: list,
    current: list.filter((p) => !p.left),
    me: list[0],
    currency: "USD",
    title: "Goa",
  }) as unknown as TabView;

const KEY = "expense:me";
const keep = (over: Partial<Omit<SavedExpenseForm, "values">> & { values?: Partial<SavedExpenseForm["values"]> }) =>
  localStorage.setItem(
    `tabit:draft:${KEY}`,
    JSON.stringify({
      savedAt: Date.now(),
      value: {
        tabId: "t1",
        payerParticipantId: null,
        split: null,
        repeat: null,
        ...over,
        values: {
          amount: "100.00",
          currency: "USD",
          description: "Dinner",
          expenseDate: new Date(2026, 11, 3, 12).toISOString(),
          participantIds: ["p-me", "p-priya"],
          ...over.values,
        },
      },
    }),
  );

const client = new QueryClient();
const form = (list = people, onAdded = vi.fn()) => (
  <QueryClientProvider client={client}>
    <AddExpenseForm view={viewOf(list)} draftKey={KEY} onAdded={onAdded} />
  </QueryClientProvider>
);
const press = (keys: string) => {
  for (const k of keys) {
    fireEvent.click(screen.getByRole("button", { name: k === "." ? "Decimal point" : k }));
  }
};
const describe_ = (text: string) =>
  fireEvent.change(screen.getByLabelText("What was it for?"), { target: { value: text } });
const add = () => fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
const body = async () => {
  await waitFor(() => expect(mocks.create).toHaveBeenCalled());
  return mocks.create.mock.calls[0]![1];
};

beforeEach(() => {
  stubLocalStorage();
  mocks.create.mockResolvedValue({ success: true, expenseId: "e1", tabId: "t1" });
  mocks.fxPreview.mockResolvedValue({ success: true, amountTab: 108.01, tabCurrency: "USD" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("starts with you paying for everyone, also whoever joins meanwhile", async () => {
  const view = render(form(people.slice(0, 2)));
  press("12.5");
  describe_("Taxi");
  view.rerender(form(people));
  add();
  expect(await body()).toMatchObject({
    amount: 12.5,
    currency: "USD",
    description: "Taxi",
    paidById: "me",
    splitType: "equal",
    participantIds: ["p-me", "p-mei", "p-priya"],
  });
});

test("someone who left isn't offered for a new expense", async () => {
  render(form([...people, person("p-gone", "Gus", "gus", true)]));
  expect(screen.queryByRole("button", { name: "Include Gus" })).toBeNull();
  press("9");
  describe_("Tea");
  add();
  expect((await body()).participantIds).toEqual(["p-me", "p-mei", "p-priya"]);
});

test("a repeat can't end before the expense", () => {
  keep({ repeat: { schedule: { type: "monthly_nth", dayOfMonth: 3 }, endsOn: "2026-12-01" } });
  render(form());
  add();
  expect(screen.getByRole("alert").textContent).toContain("stops repeating before");
  expect(mocks.create).not.toHaveBeenCalled();
});

test("says what's missing instead of saving", () => {
  render(form());
  add();
  expect(screen.getByRole("alert").textContent).toContain("Enter an amount.");
  press("5");
  expect(screen.queryByRole("alert")).toBeNull();
  add();
  expect(screen.getByRole("alert").textContent).toContain("Say what it was for.");
  expect(document.activeElement).toBe(screen.getByLabelText("What was it for?"));
  expect(mocks.create).not.toHaveBeenCalled();
});

test("tapping a face leaves someone out, but not everyone", async () => {
  render(form());
  press("30");
  describe_("Tea");
  expect(screen.getAllByText("$10.00")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Include Priya" }));
  expect(screen.getAllByText("$15.00")).toHaveLength(2);
  add();
  expect((await body()).participantIds).toEqual(["p-me", "p-mei"]);
  cleanup();

  render(form());
  for (const name of ["You", "Mei", "Priya"]) {
    fireEvent.click(screen.getByRole("button", { name: `Include ${name}` }));
  }
  expect(screen.getByRole("alert").textContent).toContain("At least one person");
});

test("a kept expense comes back, without people who left, and can start over", async () => {
  keep({ payerParticipantId: "p-mei", values: { participantIds: ["p-me", "p-mei", "p-gone"] } });
  render(form());
  expect(screen.getByText("We kept your unsaved expense")).toBeTruthy();
  add();
  expect(await body()).toMatchObject({
    amount: 100,
    paidById: "mei",
    participantIds: ["p-me", "p-mei"],
    expenseDate: new Date(2026, 11, 3, 12).toISOString(),
  });
  cleanup();

  keep({});
  render(form());
  fireEvent.click(screen.getByRole("button", { name: "Start over" }));
  expect((screen.getByLabelText("What was it for?") as HTMLInputElement).value).toBe("");
  expect(localStorage.getItem(`tabit:draft:${KEY}`)).toBeNull();
});

test("a kept expense from another tab brings only what was typed", () => {
  keep({ tabId: "t2", payerParticipantId: "p-x", values: { currency: "EUR" } });
  render(form());
  expect((screen.getByLabelText("What was it for?") as HTMLInputElement).value).toBe("Dinner");
  expect(screen.getByRole("button", { name: /You paid/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Currency: USD/ })).toBeTruthy();
});

test("a kept expense from another tab stays in the foreign currency it was paid in", () => {
  keep({ tabId: "t2", foreign: true, values: { currency: "JPY" } });
  render(form());
  expect(screen.getByRole("button", { name: /Currency: JPY/ })).toBeTruthy();
});

test("exact amounts in another currency are saved in the tab's, adding up to its total", async () => {
  keep({
    values: { currency: "EUR" },
    split: {
      splitType: "custom",
      splits: [{ userId: "me", amount: 40 }, { userId: "p-priya", amount: 60 }],
    },
  });
  render(form());
  add();
  expect(screen.getByRole("alert").textContent).toContain("Getting the exchange rate");
  await waitFor(() => {
    add();
    expect(mocks.create).toHaveBeenCalled();
  });
  expect(mocks.create.mock.calls[0]![1]).toMatchObject({
    amount: 100,
    currency: "EUR",
    splitType: "custom",
    splits: [{ userId: "me", amount: 43.2 }, { userId: "p-priya", amount: 64.81 }],
  });
});

test("changing the amount under an exact split asks to fix the split", () => {
  keep({
    split: {
      splitType: "custom",
      splits: [{ userId: "me", amount: 40 }, { userId: "p-priya", amount: 60 }],
    },
  });
  render(form());
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  add();
  expect(screen.getByRole("alert").textContent).toContain("don’t add up");
  expect(mocks.create).not.toHaveBeenCalled();
});

test("a repeat starts on the expense's day and repeats the same expense", async () => {
  keep({ repeat: { schedule: { type: "monthly_nth", dayOfMonth: 3 }, maxCount: 12 } });
  render(form());
  add();
  expect((await body()).createRecurringRule).toMatchObject({
    startsOn: "2026-12-03",
    maxCount: 12,
    template: { amount: 100, description: "Dinner", participantIds: ["p-me", "p-priya"] },
  });
});

test("a failed save shows why and can be tried again", async () => {
  mocks.create.mockResolvedValueOnce({ success: false, error: "Tab not found" });
  const onAdded = vi.fn();
  render(form(people, onAdded));
  press("8");
  describe_("Tea");
  add();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Tab not found"));
  add();
  await waitFor(() => expect(onAdded).toHaveBeenCalledOnce());
  expect(onAdded.mock.calls[0]![0]).toMatchObject({
    tabId: "t1",
    expenseId: "e1",
    tabName: "Goa",
    entered: { description: "Tea", amount: 8, currency: "USD" },
  });
});
