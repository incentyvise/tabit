import { describe, test, expect, vi, beforeEach } from "vitest";
import { expenseService } from "./expense.js";
import { expense, tab, user as userData } from "data";
import { notificationService } from "./notification.js";
import { convertToTabCurrency } from "./fx-rate.js";

vi.mock("./fx-rate.js", () => ({
  convertToTabCurrency: vi.fn(async (input: { originalAmount: number }) => ({
    success: true,
    data: { amountTab: input.originalAmount, rateDate: "2024-01-01" },
  })),
}));

const baseCreateInput = {
  tabId: "tab1",
  paidById: "user1",
  amount: 100,
  description: "Test",
  splitType: "equal" as const,
  expenseDate: new Date(),
};

const baseMembers = [
  { userId: "user1", role: "member" },
  { userId: "user2", role: "member" },
];

const baseTabDetail = {
  id: "tab1",
  name: "Test tab",
  currency: "USD",
  isDirect: false,
  archivedAt: null,
  createdAt: new Date(),
  members: [
    {
      userId: "user1",
      role: "member",
      user: { id: "user1", email: "a@test.com", name: "U1", username: "u1" },
    },
    {
      userId: "user2",
      role: "member",
      user: { id: "user2", email: "b@test.com", name: "U2", username: "u2" },
    },
  ],
  participants: [
    {
      id: "pid-user1",
      kind: "member",
      userId: "user1",
      displayName: "U1",
      user: { id: "user1", email: "a@test.com", name: "U1", username: "u1" },
    },
    {
      id: "pid-user2",
      kind: "member",
      userId: "user2",
      displayName: "U2",
      user: { id: "user2", email: "b@test.com", name: "U2", username: "u2" },
    },
  ],
};

describe("expenseService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(tab.getWithMembers).mockResolvedValue(baseTabDetail);
  });

  describe("getForTab", () => {
    test("returns error if user is not a member", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.getForTab("tab1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member");
        expect(result.status).toBe(403);
      }
    });

    test("returns expenses if user is a member", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(expense.getForTab).mockResolvedValue({
        expenses: [
          {
            id: "exp1",
            tabId: "tab1",
            paidById: "user1",
            paidByParticipantId: "pid-user1",
            amount: 100,
            currency: "USD",
            originalAmount: 100,
            description: "Test",
            splitType: "equal",
            expenseDate: new Date(),
            createdAt: new Date(),
            deletedAt: null,
            paidBy: { id: "user1" },
            splits: [],
            reactions: [],
          },
        ],
        total: 1,
      });

      const result = await expenseService.getForTab("tab1", "user1");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.expenses).toHaveLength(1);
        expect(result.data.total).toBe(1);
      }
    });
  });

  describe("getById", () => {
    test("returns error if user is not a member", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.getById("tab1", "exp1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member");
        expect(result.status).toBe(403);
      }
    });

    test("returns error if expense not found", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(expense.getById).mockResolvedValue(null);

      const result = await expenseService.getById("tab1", "exp1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Expense not found");
        expect(result.status).toBe(404);
      }
    });
  });

  describe("create", () => {
    test("returns error if performer is not a member", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.create(baseCreateInput, "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member of this tab");
        expect(result.status).toBe(403);
      }
    });

    test("validates payer is a member", async () => {
      vi.mocked(tab.isMember)
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);

      const result = await expenseService.create(baseCreateInput, "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Payer must be a tab participant");
      }
    });

    test("validates at least one participant", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue([baseMembers[0]!]);
      vi.mocked(tab.getWithMembers).mockResolvedValue({
        ...baseTabDetail,
        members: [baseTabDetail.members[0]!],
        // Only the payer resolves; participantIds below resolves to no one,
        // so the split itself ends up empty (payer alone doesn't count).
        participants: [baseTabDetail.participants[0]!],
      });

      const result = await expenseService.create(
        { ...baseCreateInput, participantIds: ["nonexistent-participant"] },
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("At least one person must be in the split");
      }
    });

    test("validates payer cannot be only participant", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue([{ userId: "user1", role: "member" }]);
      vi.mocked(tab.getWithMembers).mockResolvedValue({
        ...baseTabDetail,
        members: [baseTabDetail.members[0]!],
        participants: [baseTabDetail.participants[0]!],
      });

      const result = await expenseService.create(baseCreateInput, "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Payer cannot be the only member of the split");
      }
    });

    test("validates custom split requires splits array", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);

      const result = await expenseService.create(
        { ...baseCreateInput, splitType: "custom" },
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe(
          "Custom split requires one entry per participant with amounts",
        );
      }
    });

    test("success path: equal split with only non-payer as participant", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);
      vi.mocked(tab.getTabInfoForNotifications).mockResolvedValue({
        name: "Test Tab",
        isDirect: false,
        currency: "USD",
        displayName: "Test Tab",
      });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(userData.getByIds).mockResolvedValue([
        { id: "user2", name: "User 2", username: "user2" },
      ]);
      vi.mocked(expense.create).mockResolvedValue("exp1");

      const result = await expenseService.create(
        {
          ...baseCreateInput,
          participantIds: ["user2"],
        },
        "user1",
      );

      expect(result.success).toBe(true);
      const createCall = vi.mocked(expense.create).mock.calls[0][0];
      expect(createCall.splits).toEqual([
        { participantId: "pid-user2", userId: "user2", amount: 100, weight: undefined },
      ]);
    });

    test("success path: equal split with 2 people", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);
      vi.mocked(tab.getTabInfoForNotifications).mockResolvedValue({
        name: "Test Tab",
        isDirect: false,
        currency: "USD",
        displayName: "Test Tab",
      });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(userData.getByIds).mockResolvedValue([
        { id: "user1", name: "User 1", username: "user1" },
        { id: "user2", name: "User 2", username: "user2" },
      ]);
      vi.mocked(expense.create).mockResolvedValue("exp1");

      const result = await expenseService.create(baseCreateInput, "user1");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.expenseId).toBe("exp1");
      }
      expect(expense.create).toHaveBeenCalled();
      const createCall = vi.mocked(expense.create).mock.calls[0][0];
      expect(createCall.splits).toHaveLength(2);
      expect(createCall.splits?.every((s) => s.weight === undefined)).toBe(true);
      expect(createCall.splits?.reduce((a, s) => a + s.amount, 0)).toBe(100);
    });

    test("success path: equal split with 3 people", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue([
        ...baseMembers,
        { userId: "user3", role: "member" },
      ]);
      vi.mocked(tab.getWithMembers).mockResolvedValue({
        ...baseTabDetail,
        members: [
          ...baseTabDetail.members,
          {
            userId: "user3",
            role: "member",
            user: { id: "user3", email: "c@test.com", name: "U3", username: "u3" },
          },
        ],
        participants: [
          ...baseTabDetail.participants,
          {
            id: "pid-user3",
            kind: "member",
            userId: "user3",
            displayName: "U3",
            user: { id: "user3", email: "c@test.com", name: "U3", username: "u3" },
          },
        ],
      });
      vi.mocked(tab.getTabInfoForNotifications).mockResolvedValue({
        name: "Test Tab",
        isDirect: false,
        currency: "USD",
        displayName: "Test Tab",
      });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(userData.getByIds).mockResolvedValue([
        { id: "user1", name: "User 1", username: "user1" },
        { id: "user2", name: "User 2", username: "user2" },
        { id: "user3", name: "User 3", username: "user3" },
      ]);
      vi.mocked(expense.create).mockResolvedValue("exp1");

      const result = await expenseService.create(
        { ...baseCreateInput, amount: 10 },
        "user1",
      );

      expect(result.success).toBe(true);
      const createCall = vi.mocked(expense.create).mock.calls[0][0];
      expect(createCall.splits).toHaveLength(3);
      expect(createCall.splits?.reduce((a, s) => a + s.amount, 0)).toBe(10);
    });

    test("success path: custom split", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);
      vi.mocked(tab.getTabInfoForNotifications).mockResolvedValue({
        name: "Test Tab",
        isDirect: false,
        currency: "USD",
        displayName: "Test Tab",
      });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(userData.getByIds).mockResolvedValue([
        { id: "user1", name: "User 1", username: "user1" },
        { id: "user2", name: "User 2", username: "user2" },
      ]);
      vi.mocked(expense.create).mockResolvedValue("exp1");

      const result = await expenseService.create(
        {
          ...baseCreateInput,
          splitType: "custom",
          splits: [
            { userId: "user1", amount: 60 },
            { userId: "user2", amount: 40 },
          ],
        },
        "user1",
      );

      expect(result.success).toBe(true);
      const createCall = vi.mocked(expense.create).mock.calls[0][0];
      expect(createCall.splits).toEqual([
        { participantId: "pid-user1", userId: "user1", amount: 60, weight: undefined },
        { participantId: "pid-user2", userId: "user2", amount: 40, weight: undefined },
      ]);
    });

    test("rejects custom split when amounts do not sum to total", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);

      const result = await expenseService.create(
        {
          ...baseCreateInput,
          splitType: "custom",
          splits: [
            { userId: "user1", amount: 60 },
            { userId: "user2", amount: 30 },
          ],
        },
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe(
          "Custom split amounts must sum to the expense total",
        );
      }
    });

    test("success path: percent split", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);
      vi.mocked(tab.getTabInfoForNotifications).mockResolvedValue({
        name: "Test Tab",
        isDirect: false,
        currency: "USD",
        displayName: "Test Tab",
      });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(userData.getByIds).mockResolvedValue([
        { id: "user1", name: "User 1", username: "user1" },
        { id: "user2", name: "User 2", username: "user2" },
      ]);
      vi.mocked(expense.create).mockResolvedValue("exp1");

      const result = await expenseService.create(
        {
          ...baseCreateInput,
          amount: 100,
          splitType: "percent",
          splits: [
            { userId: "user1", weight: 60 },
            { userId: "user2", weight: 40 },
          ],
        },
        "user1",
      );

      expect(result.success).toBe(true);
      const createCall = vi.mocked(expense.create).mock.calls[0][0];
      expect(createCall.splits).toHaveLength(2);
      expect(createCall.splits?.reduce((a, s) => a + s.amount, 0)).toBe(100);
      expect(createCall.splits?.[0]?.weight).toBe(60);
      expect(createCall.splits?.[1]?.weight).toBe(40);
    });

    test("rejects percent split when weights do not sum to 100", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);

      const result = await expenseService.create(
        {
          ...baseCreateInput,
          splitType: "percent",
          splits: [
            { userId: "user1", weight: 50 },
            { userId: "user2", weight: 40 },
          ],
        },
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Percentages must sum to 100");
      }
    });

    test("success path: shares split", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);
      vi.mocked(tab.getTabInfoForNotifications).mockResolvedValue({
        name: "Test Tab",
        isDirect: false,
        currency: "USD",
        displayName: "Test Tab",
      });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(userData.getByIds).mockResolvedValue([
        { id: "user1", name: "User 1", username: "user1" },
        { id: "user2", name: "User 2", username: "user2" },
      ]);
      vi.mocked(expense.create).mockResolvedValue("exp1");

      const result = await expenseService.create(
        {
          ...baseCreateInput,
          amount: 100,
          splitType: "shares",
          splits: [
            { userId: "user1", weight: 2 },
            { userId: "user2", weight: 1 },
          ],
        },
        "user1",
      );

      expect(result.success).toBe(true);
      const createCall = vi.mocked(expense.create).mock.calls[0][0];
      expect(createCall.splits).toHaveLength(2);
      expect(createCall.splits?.reduce((a, s) => a + s.amount, 0)).toBe(100);
      expect(createCall.splits?.[0]?.weight).toBe(2);
      expect(createCall.splits?.[1]?.weight).toBe(1);
    });

    test("rejects shares split with non-integer weight", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getMembers).mockResolvedValue(baseMembers);

      const result = await expenseService.create(
        {
          ...baseCreateInput,
          splitType: "shares",
          splits: [
            { userId: "user1", weight: 1.5 },
            { userId: "user2", weight: 1 },
          ],
        },
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Share counts must be positive integers");
      }
    });
  });

  describe("update", () => {
    test("returns error if user is not a member", async () => {
      vi.mocked(expense.getById).mockResolvedValue({
        id: "exp1",
        tabId: "tab1",
        paidById: "user1",
        paidByParticipantId: "pid-user1",
        payerPartName: null,
        recurringRuleId: null,
        amount: 100,
        currency: "USD",
        originalAmount: 100,
        description: "Test",
        splitType: "equal",
        expenseDate: new Date(),
        createdAt: new Date(),
        deletedAt: null,
        paidBy: { id: "user1", email: "u1@test.com", name: "User 1", username: "user1" },
        paidByEmail: "u1@test.com",
        paidByName: "User 1",
        paidByUsername: "user1",
        splits: [
          {
            id: "s1",
            expenseId: "exp1",
            userId: "user2",
            participantId: "pid-user2",
            amount: 50,
            weight: null,
            user: { id: "user2", email: "u2@test.com", name: "User 2", username: "user2" },
          },
        ],
        reactions: [],
      });
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.update(
        "tab1",
        "exp1",
        baseCreateInput,
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member");
        expect(result.status).toBe(403);
      }
    });

    test("returns error if expense not found", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(expense.getById).mockResolvedValue(null);

      const result = await expenseService.update(
        "tab1",
        "exp1",
        baseCreateInput,
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Expense not found");
        expect(result.status).toBe(404);
      }
    });

    test("returns error if editing deleted expense", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(expense.getById).mockResolvedValue({
        id: "exp1",
        tabId: "tab1",
        paidById: "user1",
        paidByParticipantId: "pid-user1",
        payerPartName: null,
        recurringRuleId: null,
        amount: 100,
        currency: "USD",
        originalAmount: 100,
        description: "Test",
        splitType: "equal",
        expenseDate: new Date(),
        createdAt: new Date(),
        deletedAt: new Date(),
        paidBy: { id: "user1", email: "u1@test.com", name: "User 1", username: "user1" },
        paidByEmail: "u1@test.com",
        paidByName: "User 1",
        paidByUsername: "user1",
        splits: [
          {
            id: "s1",
            expenseId: "exp1",
            userId: "user2",
            participantId: "pid-user2",
            amount: 50,
            weight: null,
            user: { id: "user2", email: "u2@test.com", name: "User 2", username: "user2" },
          },
        ],
        reactions: [],
      });

      const result = await expenseService.update(
        "tab1",
        "exp1",
        baseCreateInput,
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Cannot edit a deleted expense");
      }
    });
  });

  describe("delete", () => {
    test("returns error if user is not a member", async () => {
      vi.mocked(expense.getById).mockResolvedValue({
        id: "exp1",
        tabId: "tab1",
        paidById: "user1",
        paidByParticipantId: "pid-user1",
        payerPartName: null,
        recurringRuleId: null,
        amount: 100,
        currency: "USD",
        originalAmount: 100,
        description: "Test",
        splitType: "equal",
        expenseDate: new Date(),
        createdAt: new Date(),
        deletedAt: null,
        paidBy: { id: "user1", email: "u1@test.com", name: "User 1", username: "user1" },
        paidByEmail: "u1@test.com",
        paidByName: "User 1",
        paidByUsername: "user1",
        splits: [],
        reactions: [],
      });
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.delete("tab1", "exp1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member");
        expect(result.status).toBe(403);
      }
    });

    test("returns error if expense already deleted", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(expense.getById).mockResolvedValue({
        id: "exp1",
        tabId: "tab1",
        paidById: "user1",
        paidByParticipantId: "pid-user1",
        payerPartName: null,
        recurringRuleId: null,
        amount: 100,
        currency: "USD",
        originalAmount: 100,
        description: "Test",
        splitType: "equal",
        expenseDate: new Date(),
        createdAt: new Date(),
        deletedAt: new Date(),
        paidBy: { id: "user1", email: "u1@test.com", name: "User 1", username: "user1" },
        paidByEmail: "u1@test.com",
        paidByName: "User 1",
        paidByUsername: "user1",
        splits: [],
        reactions: [],
      });

      const result = await expenseService.delete("tab1", "exp1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Expense already deleted");
      }
    });
  });

  describe("restore", () => {
    test("returns error if user is not a member", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.restore("tab1", "exp1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member");
        expect(result.status).toBe(403);
      }
    });

    test("returns error if expense not deleted", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(expense.getById).mockResolvedValue({
        id: "exp1",
        tabId: "tab1",
        paidById: "user1",
        paidByParticipantId: "pid-user1",
        payerPartName: null,
        recurringRuleId: null,
        amount: 100,
        currency: "USD",
        originalAmount: 100,
        description: "Test",
        splitType: "equal",
        expenseDate: new Date(),
        createdAt: new Date(),
        deletedAt: null,
        paidBy: { id: "user1", email: "u1@test.com", name: "User 1", username: "user1" },
        paidByEmail: "u1@test.com",
        paidByName: "User 1",
        paidByUsername: "user1",
        splits: [],
        reactions: [],
      });

      const result = await expenseService.restore("tab1", "exp1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Expense is not deleted");
      }
    });
  });

  describe("createBulk", () => {
    test("returns error if user is not a member", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.createBulk(
        "tab1",
        [{ amount: 100, description: "Test", splitType: "equal", expenseDate: new Date(),
          participantIds: ["user1", "user2"] }],
        "user1",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member");
        expect(result.status).toBe(403);
      }
    });

    test("returns error if no expenses to import", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);

      const result = await expenseService.createBulk("tab1", [], "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("No expenses to import");
      }
    });
  });

  describe("createBulk with placeholders and other currencies", () => {
    const withPlaceholder = {
      ...baseTabDetail,
      participants: [
        ...baseTabDetail.participants,
        { id: "pid-sam", kind: "placeholder", userId: null, displayName: "Sam", user: null },
      ],
    };
    const row = { description: "Dinner", splitType: "custom", expenseDate: "2024-04-15" };

    beforeEach(() => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getCurrency).mockResolvedValue("USD");
      vi.mocked(tab.getWithMembers).mockResolvedValue(withPlaceholder as never);
      vi.mocked(expense.createBulk).mockResolvedValue(["e1"]);
    });

    const written = () => vi.mocked(expense.createBulk).mock.calls[0]![0][0]!;

    test("custom split can include a placeholder", async () => {
      const result = await expenseService.createBulk(
        "tab1",
        [
          {
            ...row,
            amount: 30,
            paidById: "user1",
            participantIds: ["user1", "pid-sam"],
            splits: [
              { userId: "user1", amount: 10 },
              { userId: "pid-sam", amount: 20 },
            ],
          },
        ],
        "user1",
      );

      expect(result).toMatchObject({ success: true, data: { imported: 1, failed: 0 } });
      expect(written().splits).toEqual([
        expect.objectContaining({ userId: "user1", participantId: "pid-user1", amount: "10" }),
        expect.objectContaining({ userId: null, participantId: "pid-sam", amount: "20" }),
      ]);
    });

    test("a placeholder can pay, and someone else can owe it all", async () => {
      const result = await expenseService.createBulk(
        "tab1",
        [
          {
            ...row,
            amount: 30,
            paidByParticipantId: "pid-sam",
            participantIds: ["user1"],
            splits: [{ userId: "user1", amount: 30 }],
          },
        ],
        "user1",
      );

      expect(result).toMatchObject({ success: true, data: { imported: 1 } });
      expect(written()).toMatchObject({ paidById: null, paidByParticipantId: "pid-sam" });
    });

    test("splits in the expense's currency are converted and still add up", async () => {
      const at110: typeof convertToTabCurrency = async (input) => ({
        success: true,
        data: { amountTab: Math.round(input.originalAmount * 110) / 100, rateDate: "2024-04-15" },
      });
      // Once to cache the day's rate, once for the row.
      vi.mocked(convertToTabCurrency).mockImplementationOnce(at110).mockImplementationOnce(at110);

      const result = await expenseService.createBulk(
        "tab1",
        [
          {
            ...row,
            amount: 10,
            currency: "EUR",
            splitsInExpenseCurrency: true,
            paidById: "user1",
            participantIds: ["user1", "user2", "pid-sam"],
            splits: [
              { userId: "user1", amount: 3.34 },
              { userId: "user2", amount: 3.33 },
              { userId: "pid-sam", amount: 3.33 },
            ],
          },
        ],
        "user1",
      );

      expect(result).toMatchObject({ success: true, data: { imported: 1 } });
      expect(written()).toMatchObject({ amount: "11", currency: "EUR", originalAmount: "10" });
      const sum = written().splits.reduce((a, s) => a + Number(s.amount), 0);
      expect(sum).toBeCloseTo(11, 5);
    });

    test("a share too small for the tab's currency becomes one cent", async () => {
      const vnd: typeof convertToTabCurrency = async (input) => ({
        success: true,
        data: { amountTab: Math.round((input.originalAmount / 25000) * 100) / 100, rateDate: "2024-04-15" },
      });
      vi.mocked(convertToTabCurrency).mockImplementationOnce(vnd).mockImplementationOnce(vnd);

      const result = await expenseService.createBulk(
        "tab1",
        [
          {
            ...row,
            amount: 200000,
            currency: "VND",
            splitsInExpenseCurrency: true,
            paidById: "user1",
            participantIds: ["user1", "pid-sam"],
            splits: [
              { userId: "user1", amount: 199900 },
              { userId: "pid-sam", amount: 100 },
            ],
          },
        ],
        "user1",
      );

      expect(result).toMatchObject({ success: true, data: { imported: 1, failed: 0 } });
      expect(written().splits.map((s) => s.amount)).toEqual(["7.99", "0.01"]);
    });

    test("rejects a split naming the same person twice", async () => {
      const result = await expenseService.createBulk(
        "tab1",
        [
          {
            ...row,
            amount: 30,
            paidById: "user1",
            participantIds: ["user1", "user2"],
            splits: [
              { userId: "user2", amount: 10 },
              { userId: "pid-user2", amount: 20 },
            ],
          },
        ],
        "user1",
      );

      expect(result).toMatchObject({ success: true, data: { imported: 0, failed: 1 } });
    });
  });

  describe("addReaction", () => {
    test("returns error if user is not a member", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.addReaction("tab1", "exp1", "thumbsup", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member");
        expect(result.status).toBe(403);
      }
    });

    test("returns error if expense not found", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(expense.getById).mockResolvedValue(null);

      const result = await expenseService.addReaction("tab1", "exp1", "thumbsup", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Expense not found");
      }
    });

    test("returns error if emoji invalid", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);

      const result = await expenseService.addReaction("tab1", "exp1", "", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Invalid emoji");
      }
    });
  });

  describe("removeReaction", () => {
    test("returns error if user is not a member", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(false);

      const result = await expenseService.removeReaction("tab1", "exp1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Not a member");
        expect(result.status).toBe(403);
      }
    });

    test("returns error if expense not found", async () => {
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(expense.getById).mockResolvedValue(null);

      const result = await expenseService.removeReaction("tab1", "exp1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Expense not found");
      }
    });
  });

  describe("notification recipients", () => {
    const u = (id: string) => ({ id, email: `${id}@test.com`, name: id.toUpperCase(), username: id });
    const threeTab = {
      ...baseTabDetail,
      members: ["user1", "user2", "user3"].map((id) => ({ userId: id, role: "member", user: u(id) })),
      participants: ["user1", "user2", "user3"].map((id) => ({
        id: `pid-${id}`,
        kind: "member",
        userId: id,
        displayName: id.toUpperCase(),
        user: u(id),
      })),
    };
    const storedExpense = (over: Record<string, unknown>) => ({
      id: "exp1",
      tabId: "tab1",
      paidById: "user1",
      paidByParticipantId: "pid-user1",
      payerPartName: null,
      recurringRuleId: null,
      amount: 90,
      currency: "USD",
      originalAmount: 90,
      description: "Dinner",
      splitType: "equal",
      expenseDate: new Date(),
      createdAt: new Date(),
      deletedAt: null,
      paidBy: u("user1"),
      paidByEmail: "user1@test.com",
      paidByName: "USER1",
      paidByUsername: "user1",
      splits: [],
      reactions: [],
      ...over,
    });
    const split = (userId: string, amount: number) => ({
      id: `s-${userId}`,
      expenseId: "exp1",
      userId,
      participantId: `pid-${userId}`,
      amount,
      weight: null,
      user: u(userId),
    });
    const calls = (fn: (...args: never[]) => unknown) =>
      new Map(
        (vi.mocked(fn).mock.calls as unknown as Array<[string, Record<string, unknown>]>).map(
          ([userId, params]) => [userId, params],
        ),
      );

    beforeEach(() => {
      vi.mocked(tab.getWithMembers).mockResolvedValue(threeTab as never);
      vi.mocked(tab.isMember).mockResolvedValue(true);
      vi.mocked(tab.getTabInfoForNotifications).mockResolvedValue({
        name: "Trip",
        isDirect: false,
        currency: "USD",
        displayName: "Trip",
      });
      vi.mocked(userData.getById).mockImplementation(
        async (id: string) => ({ ...u(id), defaultCurrency: "USD" }) as never,
      );
    });

    test("create: notifies a payer outside the split, sent by the person who added it", async () => {
      vi.mocked(expense.create).mockResolvedValue("exp1");

      const result = await expenseService.create(
        { ...baseCreateInput, amount: 90, paidById: "user2", participantIds: ["user3"] },
        "user1",
      );

      expect(result.success).toBe(true);
      const sent = calls(notificationService.publishExpenseAddedToUser);
      expect([...sent.keys()].sort()).toEqual(["user2", "user3"]);
      expect(sent.get("user2")).toMatchObject({
        fromUserId: "user1",
        fromUserName: "USER1",
        payerName: "USER2",
        recipientIsPayer: true,
        recipientOwedAmount: "90",
        recipientOweAmount: undefined,
      });
      expect(sent.get("user3")).toMatchObject({
        fromUserId: "user1",
        payerName: "USER2",
        recipientOweAmount: "90",
        recipientIsPayer: undefined,
      });
    });

    test("create: payer in the split is owed the others' shares", async () => {
      vi.mocked(expense.create).mockResolvedValue("exp1");

      await expenseService.create(
        { ...baseCreateInput, amount: 90, paidById: "user2" },
        "user1",
      );

      const sent = calls(notificationService.publishExpenseAddedToUser);
      expect([...sent.keys()].sort()).toEqual(["user2", "user3"]);
      expect(sent.get("user2")).toMatchObject({ recipientIsPayer: true, recipientOwedAmount: "60" });
      expect(sent.get("user3")).toMatchObject({ recipientOweAmount: "30" });
    });

    test("create: the actor paying gets no payerName and no notification", async () => {
      vi.mocked(expense.create).mockResolvedValue("exp1");

      await expenseService.create({ ...baseCreateInput, amount: 90 }, "user1");

      const sent = calls(notificationService.publishExpenseAddedToUser);
      expect([...sent.keys()].sort()).toEqual(["user2", "user3"]);
      expect(sent.get("user2")?.payerName).toBeUndefined();
    });

    test("update: notifies people removed from the split and the old payer", async () => {
      vi.mocked(expense.getById).mockResolvedValue(
        storedExpense({
          paidById: "user2",
          paidByParticipantId: "pid-user2",
          splits: [split("user2", 45), split("user3", 45)],
        }) as never,
      );

      const result = await expenseService.update(
        "tab1",
        "exp1",
        { ...baseCreateInput, amount: 90, description: "Dinner", paidById: "user1", participantIds: ["user1", "user3"] },
        "user1",
      );

      expect(result.success).toBe(true);
      const sent = calls(notificationService.publishExpenseUpdatedToUser);
      expect([...sent.keys()].sort()).toEqual(["user2", "user3"]);
      expect(sent.get("user2")).toMatchObject({ removedFromExpense: true });
      expect(sent.get("user3")).toMatchObject({
        recipientOweAmount: "45",
        removedFromExpense: undefined,
        shareChanged: false,
      });
    });

    test("update: skips people who have left the tab; flags new share", async () => {
      vi.mocked(tab.getWithMembers).mockResolvedValue({
        ...threeTab,
        members: threeTab.members.filter((m) => m.userId !== "user2"),
        participants: threeTab.participants.map((p) =>
          p.userId === "user2" ? { ...p, kind: "placeholder", userId: null } : p,
        ),
      } as never);
      vi.mocked(expense.getById).mockResolvedValue(
        storedExpense({ splits: [split("user1", 45), split("user2", 45)] }) as never,
      );

      await expenseService.update(
        "tab1",
        "exp1",
        { ...baseCreateInput, amount: 90, description: "Dinner", participantIds: ["user1", "user3"] },
        "user1",
      );

      const sent = calls(notificationService.publishExpenseUpdatedToUser);
      expect([...sent.keys()]).toEqual(["user3"]);
      expect(sent.get("user3")).toMatchObject({ shareChanged: true, recipientOweAmount: "45" });
    });

    test("update: a payer who left can stay, but nobody else who left can become one", async () => {
      vi.mocked(tab.getWithMembers).mockResolvedValue(threeTab as never);
      vi.mocked(tab.isMember).mockImplementation(async (_tab, id) => id === "user1");
      const paidBy = (n: number) =>
        storedExpense({ paidById: `user${n}`, paidByParticipantId: `pid-user${n}` }) as never;
      const input = {
        ...baseCreateInput,
        amount: 90,
        paidById: "user2",
        participantIds: ["user1", "user2"],
      };

      vi.mocked(expense.getById).mockResolvedValue(paidBy(2));
      expect((await expenseService.update("tab1", "exp1", input, "user1")).success).toBe(true);
      vi.mocked(expense.getById).mockResolvedValue(paidBy(3));
      expect(await expenseService.update("tab1", "exp1", input, "user1")).toMatchObject({
        error: "Payer must be a tab participant",
      });
    });

    test("create: falls back to the actor's participant name", async () => {
      vi.mocked(expense.create).mockResolvedValue("exp1");
      vi.mocked(userData.getById).mockImplementation(
        async (id: string) => ({ ...u(id), name: null, username: null, defaultCurrency: "USD" }) as never,
      );

      await expenseService.create({ ...baseCreateInput, amount: 90 }, "user1");

      const sent = calls(notificationService.publishExpenseAddedToUser);
      expect(sent.get("user2")?.fromUserName).toBe("USER1");
    });

    test("restore: notifies a payer outside the split", async () => {
      vi.mocked(expense.getById).mockResolvedValue(
        storedExpense({
          paidById: "user2",
          paidByParticipantId: "pid-user2",
          deletedAt: new Date(),
          splits: [split("user3", 90)],
        }) as never,
      );

      await expenseService.restore("tab1", "exp1", "user1");

      const sent = calls(notificationService.publishExpenseRestoredToUser);
      expect([...sent.keys()].sort()).toEqual(["user2", "user3"]);
    });

    test("createBulk: only people a row involves, with their own count", async () => {
      vi.mocked(expense.createBulk).mockResolvedValue(["e1", "e2"]);
      const row = { amount: 10, description: "x", splitType: "equal", expenseDate: new Date() };

      const result = await expenseService.createBulk(
        "tab1",
        [
          { ...row, participantIds: ["user1", "user2"] },
          { ...row, participantIds: ["user1", "user2"] },
        ],
        "user1",
      );

      expect(result.success).toBe(true);
      const sent = calls(notificationService.publishExpensesBulkImportedToUser);
      expect([...sent.keys()]).toEqual(["user2"]);
      expect(sent.get("user2")).toMatchObject({ count: 2, involvedCount: 2 });
    });
  });
});
