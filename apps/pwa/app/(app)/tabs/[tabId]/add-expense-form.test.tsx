// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ExpenseDraft } from "models";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { stubLocalStorage } from "@/lib/test-storage";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  fxPreview: vi.fn(),
  toast: vi.fn(),
  notice: vi.fn(),
}));
vi.mock("@/lib/api-client", () => ({
  api: { expenses: { create: mocks.create, fxPreview: mocks.fxPreview } },
}));
vi.mock("@/lib/navigation", () => ({ useNavigate: () => vi.fn() }));
vi.mock("sonner", () => ({
  toast: Object.assign(mocks.notice, { success: mocks.toast }),
}));
vi.mock("@/components/make-recurring-expense-dialog", () => ({ MakeRecurringExpenseDialog: () => null }));

const { AddExpenseForm } = await import("./add-expense-form");

const person = (id: string, name: string) => ({ id, email: `${id}@x.test`, name, username: id });
const members = [
  { userId: "me", role: "owner", user: person("me", "Alex") },
  { userId: "mei", role: "member", user: person("mei", "Mei") },
];
const participants = [
  { id: "p-me", kind: "member", userId: "me", displayName: "Alex", user: members[0]!.user },
  { id: "p-mei", kind: "member", userId: "mei", displayName: "Mei", user: members[1]!.user },
  { id: "p-priya", kind: "placeholder", userId: null, displayName: "Priya", user: null },
];
const draft = (over: Partial<ExpenseDraft>): ExpenseDraft => ({
  tabId: "t1",
  tabName: "Goa",
  amount: 100,
  currency: "USD",
  description: "Dinner",
  date: "2026-12-03",
  payerParticipantId: "p-priya",
  participantIds: ["p-me", "p-priya"],
  split: { splitType: "equal" },
  warnings: [],
  ...over,
});
const form = (
  d?: ExpenseDraft,
  people = participants,
  userId = "me",
  props: Partial<ComponentProps<typeof AddExpenseForm>> = {},
) => (
  <AddExpenseForm
    tabId="t1"
    tabCurrency="USD"
    members={members}
    participants={people}
    currentUserId={userId}
    initialDraft={d}
    {...props}
  />
);
const save = async () => {
  const button = screen.getByRole("button", { name: "Add expense" }) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
  await waitFor(() => expect(mocks.create).toHaveBeenCalled());
  return mocks.create.mock.calls[0]!;
};

beforeEach(() => {
  stubLocalStorage();
  mocks.create.mockResolvedValue({ success: true });
  mocks.fxPreview.mockResolvedValue({ success: true, amountTab: 108.01, tabCurrency: "USD" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("a draft survives opening, a late session and a refetch, and saves only on tap", async () => {
  const d = draft({});
  const view = render(form(d, participants, ""));
  view.rerender(form(d, participants.map((p) => ({ ...p })), "me"));
  expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("100.00");
  expect(mocks.create).not.toHaveBeenCalled();
  expect(await save()).toEqual([
    "t1",
    {
      amount: 100,
      currency: "USD",
      description: "Dinner",
      expenseDate: new Date(2026, 11, 3, 12).toISOString(),
      paidByParticipantId: "p-priya",
      participantIds: ["p-me", "p-priya"],
      splitType: "equal",
    },
  ]);
});

test("a percent split with a placeholder", async () => {
  render(
    form(
      draft({
        split: {
          splitType: "percent",
          splits: [{ participantId: "p-me", weight: 30 }, { participantId: "p-priya", weight: 70 }],
        },
      }),
    ),
  );
  expect((await save())[1]).toMatchObject({
    splitType: "percent",
    splits: [{ userId: "me", weight: 30 }, { userId: "p-priya", weight: 70 }],
  });
});

test("custom amounts in another currency are saved in the tab's, adding up to its total", async () => {
  render(
    form(
      draft({
        currency: "EUR",
        split: {
          splitType: "custom",
          splits: [{ participantId: "p-me", amount: 40 }, { participantId: "p-priya", amount: 60 }],
        },
      }),
    ),
  );
  const button = screen.getByRole("button", { name: "Add expense" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect((await save())[1]).toMatchObject({
    amount: 100,
    currency: "EUR",
    splitType: "custom",
    splits: [{ userId: "me", amount: 43.2 }, { userId: "p-priya", amount: 64.81 }],
  });
});

test("a missing amount is left for the user", () => {
  render(form(draft({ amount: null })));
  expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("");
  expect((screen.getByRole("button", { name: "Add expense" }) as HTMLButtonElement).disabled).toBe(true);
});

test("without a draft the form still starts with everyone and the tab's currency", async () => {
  render(form());
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "12" } });
  fireEvent.change(screen.getByPlaceholderText("Dinner"), { target: { value: "Taxi" } });
  expect((await save())[1]).toMatchObject({
    amount: 12,
    currency: "USD",
    paidById: "me",
    participantIds: ["p-me", "p-mei", "p-priya"],
  });
});

const saved = {
  success: true,
  expenseId: "e1",
  tabId: "t1",
  amount: 90,
  description: "Dinner",
  tabName: "Goa",
  currency: "EUR",
  participants: [],
};

test("Add expense hands the saved expense to the caller, which moves on", async () => {
  mocks.create.mockResolvedValue(saved);
  const onSuccess = vi.fn();
  const onExpenseCreated = vi.fn();
  render(form(draft({}), participants, "me", { onSuccess, onExpenseCreated }));
  await save();
  await waitFor(() =>
    expect(onSuccess).toHaveBeenCalledWith({
      tabId: "t1",
      expenseId: "e1",
      description: "Dinner",
      amount: 90,
      currency: "EUR",
    }),
  );
  expect(onExpenseCreated).toHaveBeenCalledOnce();
  // The caller tells the user, after navigating.
  expect(mocks.toast).not.toHaveBeenCalled();
});

test("a save whose reply lacks the details still lands on this tab", async () => {
  const onSuccess = vi.fn();
  render(form(draft({}), participants, "me", { onSuccess }));
  await save();
  await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ tabId: "t1" }));
});

test("Save and add another stays, clears the form, focuses the description and toasts", async () => {
  mocks.create.mockResolvedValue(saved);
  const onSuccess = vi.fn();
  render(form(undefined, participants, "me", { onSuccess }));
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "90" } });
  fireEvent.change(screen.getByPlaceholderText("Dinner"), { target: { value: "Dinner" } });
  const again = screen.getByRole("button", { name: "Save and add another" }) as HTMLButtonElement;
  await waitFor(() => expect(again.disabled).toBe(false));
  fireEvent.click(again);
  await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
  expect(mocks.toast.mock.calls[0]![0]).toBe("Dinner · €90.00 added");
  expect(mocks.toast.mock.calls[0]![1].action.label).toBe("Edit");
  expect(onSuccess).not.toHaveBeenCalled();
  const description = screen.getByPlaceholderText("Dinner") as HTMLInputElement;
  await waitFor(() => expect(description.value).toBe(""));
  await waitFor(() => expect(document.activeElement).toBe(description));
});

test("Save and add another can hand over instead of clearing, and can be hidden", async () => {
  mocks.create.mockResolvedValue(saved);
  const onAddAnother = vi.fn();
  const view = render(form(draft({}), participants, "me", { onAddAnother }));
  const again = screen.getByRole("button", { name: "Save and add another" }) as HTMLButtonElement;
  await waitFor(() => expect(again.disabled).toBe(false));
  fireEvent.click(again);
  await waitFor(() => expect(onAddAnother).toHaveBeenCalledOnce());
  view.rerender(form(draft({}), participants, "me", { showAddAnother: false }));
  expect(screen.queryByRole("button", { name: "Save and add another" })).toBeNull();
});

test("an unsaved form comes back after the page dies, and 'add another' starts empty", async () => {
  localStorage.setItem(
    "tabit:draft:expense:me:t1",
    JSON.stringify({
      savedAt: Date.now(),
      value: {
        values: {
          amount: "42.00",
          currency: "USD",
          description: "Taxi",
          expenseDate: new Date(2026, 11, 3, 12).toISOString(),
          // "p-gone" has left the tab since.
          participantIds: ["p-me", "p-mei", "p-gone"],
        },
        payerParticipantId: "p-mei",
        splitConfig: null,
        customSplit: null,
        pendingRecurring: null,
      },
    }),
  );
  render(form());
  expect(mocks.notice).toHaveBeenCalled();
  const description = screen.getByPlaceholderText("Dinner") as HTMLInputElement;
  expect(description.value).toBe("Taxi");

  fireEvent.click(screen.getByRole("button", { name: "Save and add another" }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalled());
  expect(mocks.create.mock.calls[0]![1]).toMatchObject({
    amount: 42,
    paidById: "mei",
    participantIds: ["p-me", "p-mei"],
  });
  await waitFor(() => expect(description.value).toBe(""));
  expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("");
  expect(localStorage.getItem("tabit:draft:expense:me:t1")).toBeNull();

  fireEvent.change(description, { target: { value: "Lunch" } });
  expect(localStorage.getItem("tabit:draft:expense:me:t1")).toContain("Lunch");
});
