import { beforeEach, describe, expect, test, vi } from "vitest";
import { recurringExpense, user } from "data";
import { recurringExpenseTemplateSchema } from "models";
import { expenseService } from "./expense.js";
import { recurringExpenseService } from "./recurring-expense.js";

const template = {
  amount: 900,
  currency: "USD",
  description: "Rent",
  splitType: "equal",
  participantIds: ["pid-user1", "pid-sam"],
};

describe("recurring expenses paid by a placeholder", () => {
  beforeEach(() => vi.restoreAllMocks());

  test("each occurrence is posted with the placeholder as payer", async () => {
    vi.mocked(user.getById).mockResolvedValue({ id: "user1", timezone: "UTC" } as never);
    vi.mocked(recurringExpense.listAllActiveRules).mockResolvedValue([
      {
        id: "r1",
        tabId: "tab1",
        ownerUserId: "user1",
        status: "active",
        schedule: { type: "monthly_nth", dayOfMonth: 1 },
        template: { ...template, paidByParticipantId: "pid-sam" },
        startsOn: "2024-01-01",
        endsOn: "2024-01-31",
        maxCount: null,
        postedCount: 0,
        nextDueKey: "2024-01-01",
      },
    ] as never);
    const post = vi
      .spyOn(expenseService, "postRecurringOccurrence")
      .mockResolvedValue({ success: true, data: { expenseId: "e1", created: true } });

    await recurringExpenseService.runTick();

    expect(post).toHaveBeenCalledTimes(1);
    const input = post.mock.calls[0]![4];
    expect(input.paidByParticipantId).toBe("pid-sam");
    expect(input.paidById).toBeUndefined();
  });

  test("a template needs a payer", () => {
    expect(recurringExpenseTemplateSchema.safeParse(template).success).toBe(false);
    expect(recurringExpenseTemplateSchema.safeParse({ ...template, paidById: "user1" }).success).toBe(true);
  });
});
