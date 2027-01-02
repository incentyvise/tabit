import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("db", () => ({ db: {}, pushSubscription: {} }));
vi.mock("otel", () => ({ log: vi.fn() }));

const { getNavigatePath, getPushBody, getPushContact, getPushOptions, getPushTitle } = await import(
  "./push-delivery.js"
);

describe("push contact", () => {
  afterEach(() => vi.unstubAllEnvs());

  test.each([
    ["mailto:me@example.com", "https://tab.example.com", "mailto:me@example.com"],
    ["", "https://tab.example.com/", "https://tab.example.com"],
    // Push services reject http addresses.
    ["", "http://localhost:3003", "mailto:admin@example.com"],
  ])("VAPID_SUBJECT %j with PUBLIC_URL %s gives %s", (subject, url, expected) => {
    vi.stubEnv("VAPID_SUBJECT", subject);
    vi.stubEnv("PUBLIC_URL", url);
    expect(getPushContact()).toBe(expected);
  });
});

const settlement = {
  type: "settlement_changed",
  action: "recorded",
  tabId: "t1",
  tabName: "Trip",
  fromUserName: "Alice",
  payerName: "Alice",
  payeeName: "Bob",
  amount: "12.50",
  currencySymbol: "€",
};

describe("settlement push copy", () => {
  test("recorded", () => {
    expect(getPushTitle(settlement)).toBe(
      "Payment recorded: Alice paid Bob €12.50",
    );
    expect(getPushBody(settlement)).toBe("Alice recorded this payment in Trip.");
  });

  test("updated / deleted verbs", () => {
    expect(getPushTitle({ ...settlement, action: "updated" })).toMatch(/^Payment edited/);
    expect(getPushTitle({ ...settlement, action: "deleted" })).toMatch(/^Payment removed/);
    expect(getPushBody({ ...settlement, action: "deleted" })).toBe(
      "Alice removed this payment in Trip.",
    );
  });

  test("direct tabs omit the tab name", () => {
    expect(getPushBody({ ...settlement, isDirect: true })).toBe(
      "Alice recorded this payment.",
    );
  });

  test("opens the tab", () => {
    expect(getNavigatePath(settlement)).toBe("/tabs/t1");
  });
});

describe("other push copy", () => {
  test("expense_added uses payer, amount and tab", () => {
    expect(
      getPushTitle({
        type: "expense_added",
        fromUserName: "Bob",
        description: "Dinner",
        amount: "30",
        currencySymbol: "$",
        tabName: "Trip",
      }),
    ).toBe("Bob paid $30 for Dinner in Trip");
  });

  test("expense links go to the expense", () => {
    expect(
      getNavigatePath({ type: "expense_updated", tabId: "t1", expenseId: "e1" }),
    ).toBe("/tabs/t1/expenses/e1");
  });

  test("forcePush test notifications", () => {
    expect(getPushTitle({ type: "poke", forcePush: true })).toBe("Test push notification");
  });
});

describe("expense added for someone else", () => {
  const base = {
    type: "expense_added",
    tabId: "t1",
    expenseId: "e1",
    tabName: "Trip",
    fromUserName: "Alex",
    payerName: "Alice",
    description: "dinner",
    amount: "90",
    currencySymbol: "$",
  };

  test("title names who added it", () => {
    expect(getPushTitle(base)).toBe("Alex added $90 for dinner in Trip");
  });

  test("payer is told what they're owed", () => {
    expect(
      getPushBody({ ...base, recipientIsPayer: true, recipientOwedAmount: "60" }),
    ).toBe("You paid. You're owed $60");
  });

  test("others are told who paid and their share", () => {
    expect(getPushBody({ ...base, recipientOweAmount: "30", viaMcpClient: "Claude" })).toBe(
      "Alice paid. You owe $30 · via Claude",
    );
  });

  test("edit that changes your share but not the total", () => {
    expect(
      getPushBody({ ...base, type: "expense_updated", shareChanged: true, recipientOweAmount: "30" }),
    ).toBe("You owe $30");
  });

  test("recurring occurrence paid by someone else says who paid", () => {
    expect(
      getPushBody({
        ...base,
        recurringRuleId: "r1",
        recurringRuleTitle: "Rent rule",
        ruleOwnerName: "Alex",
        description: "Rent",
        recipientOweAmount: "300",
      }),
    ).toBe("Tab created Rent based on Rent rule by Alex. Alice paid. You owe $300.");
  });

  test("bulk import: title has the total, body the recipient's count", () => {
    const bulk = { type: "expenses_bulk_imported", tabId: "t1", tabName: "Trip", fromUserName: "Alex", count: 10, involvedCount: 2 };
    expect(getPushTitle(bulk)).toBe("Alex imported 10 expenses to Trip");
    expect(getPushBody(bulk)).toBe("2 expenses involving you in Trip");
  });

  test("removed from an edited expense", () => {
    expect(
      getPushBody({ ...base, type: "expense_updated", removedFromExpense: true }),
    ).toBe("You're no longer part of this expense");
  });
});

describe("new feature", () => {
  const payload = {
    type: "new_feature",
    changeId: "profile-pictures",
    title: "New in Tab: profile pictures",
    body: "Swap your drawn face for a photo.",
  };

  test("says what's new and opens What's new with the change", () => {
    expect(getPushTitle(payload)).toBe("New in Tab: profile pictures");
    expect(getPushBody(payload)).toBe("Swap your drawn face for a photo.");
    expect(getNavigatePath(payload)).toBe("/me/whats-new?change=profile-pictures");
  });

  test("never arrives late or as urgent, unlike everything about money", () => {
    expect(getPushOptions("new_feature")).toEqual({ TTL: 14_400, urgency: "normal" });
    expect(getPushOptions("expense_added")).toEqual({ TTL: 86_400, urgency: "high" });
  });
});

describe("pokes and payment reminders", () => {
  const poke = { type: "poke", friendTabId: "f1", fromUserName: "Sam" };
  const reminder = {
    type: "payment_reminder",
    friendTabId: "f1",
    fromUserName: "Sam",
    tone: "gentle",
    amountDisplay: "$48.00",
  };

  test("a poke says how many, and opens the tab or page of who it was", () => {
    expect(getPushTitle(poke)).toBe("Sam poked you");
    expect(getPushTitle({ ...poke, count: 7 })).toBe("Sam poked you 7 times");
    expect(getNavigatePath(poke)).toBe("/tabs/f1");
    expect(getNavigatePath({ ...poke, friendTabId: null, fromUserId: "u1" })).toBe("/friends/u1");
  });

  test("a reminder about a group names it and opens it", () => {
    expect(getNavigatePath(reminder)).toBe("/tabs/f1");
    expect(getPushBody(reminder)).not.toContain("In ");
    const inGroup = { ...reminder, groupTabId: "g1", groupName: "Trip" };
    expect(getNavigatePath(inGroup)).toBe("/tabs/g1");
    expect(getPushBody(inGroup)).toContain("$48.00");
    expect(getPushBody(inGroup)).toContain("In Trip");
  });
});
