import { describe, test, expect, vi, beforeEach } from "vitest";
import { friendService } from "./friend.js";
import { friend as friendData, user as userData, tab } from "data";
import { notificationService } from "./notification.js";
import { consumeCooldown, peekCooldown, peekRateLimit } from "queue";

describe("friendService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("sendRequest", () => {
    test("returns error if username empty", async () => {
      const result = await friendService.sendRequest("user1", "   ");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Username is required");
        expect(result.status).toBe(400);
      }
    });

    test("returns error if user not found", async () => {
      vi.mocked(userData.getByUsername).mockResolvedValue(null);

      const result = await friendService.sendRequest("user1", "nonexistent");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("User not found");
        expect(result.status).toBe(404);
      }
    });

    test("returns error if adding self", async () => {
      vi.mocked(userData.getByUsername).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });

      const result = await friendService.sendRequest("user1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("You cannot add yourself");
      }
    });

    test("returns error if already friends", async () => {
      vi.mocked(userData.getByUsername).mockResolvedValue({
        id: "user2",
        name: "User 2",
        username: "user2",
        email: "u2@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(friendData.getDirectTabBetween).mockResolvedValue("tab1");

      const result = await friendService.sendRequest("user1", "user2");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("You are already friends with this person");
      }
    });

    test("returns error if existing request", async () => {
      vi.mocked(userData.getByUsername).mockResolvedValue({
        id: "user2",
        name: "User 2",
        username: "user2",
        email: "u2@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(friendData.getDirectTabBetween).mockResolvedValue(null);
      vi.mocked(friendData.checkExistingRequest).mockResolvedValue(true);

      const result = await friendService.sendRequest("user1", "user2");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Friend request already sent");
      }
    });

    test("returns error if reverse request exists", async () => {
      vi.mocked(userData.getByUsername).mockResolvedValue({
        id: "user2",
        name: "User 2",
        username: "user2",
        email: "u2@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(friendData.getDirectTabBetween).mockResolvedValue(null);
      vi.mocked(friendData.checkExistingRequest).mockResolvedValue(false);
      vi.mocked(friendData.checkReverseRequest).mockResolvedValue(true);

      const result = await friendService.sendRequest("user1", "user2");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain("pending request from this person");
      }
    });

    test("success path: sends request and publishes notification", async () => {
      vi.mocked(userData.getByUsername).mockResolvedValue({
        id: "user2",
        name: "User 2",
        username: "user2",
        email: "u2@test.com",
        defaultCurrency: "USD",
      });
      vi.mocked(friendData.getDirectTabBetween).mockResolvedValue(null);
      vi.mocked(friendData.checkExistingRequest).mockResolvedValue(false);
      vi.mocked(friendData.checkReverseRequest).mockResolvedValue(false);
      vi.mocked(friendData.createRequest).mockResolvedValue({
        id: "req1",
        createdAt: new Date(),
      });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });

      const result = await friendService.sendRequest("user1", "user2");

      expect(result.success).toBe(true);
      expect(friendData.createRequest).toHaveBeenCalledWith("user1", "user2");
      expect(notificationService.publishFriendRequest).toHaveBeenCalled();
    });
  });

  describe("acceptRequest", () => {
    test("returns error if request not found", async () => {
      vi.mocked(friendData.getRequestByIdAndToUser).mockResolvedValue(null);

      const result = await friendService.acceptRequest("req1", "user1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Request not found or already handled");
        expect(result.status).toBe(404);
      }
    });

    test("success path: creates direct tab and publishes notification", async () => {
      vi.mocked(friendData.getRequestByIdAndToUser).mockResolvedValue({
        id: "req1",
        fromUserId: "user2",
        toUserId: "user1",
        status: "pending",
      });
      vi.mocked(friendData.updateRequestStatus).mockResolvedValue(undefined);
      vi.mocked(userData.getDefaultCurrency).mockResolvedValue("USD");
      vi.mocked(tab.createDirect).mockResolvedValue("tab1");
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });

      const result = await friendService.acceptRequest("req1", "user1");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.friendTabId).toBe("tab1");
      }
      expect(tab.createDirect).toHaveBeenCalledWith("user1", "user2", "USD");
      expect(notificationService.publishFriendRequestAccepted).toHaveBeenCalled();
    });
  });

  describe("addByToken", () => {
    test("returns error if token empty", async () => {
      const result = await friendService.addByToken("user1", "");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Invalid token");
      }
    });

    test("returns error if token invalid or expired", async () => {
      vi.mocked(friendData.getPendingFriendByToken).mockResolvedValue(null);

      const result = await friendService.addByToken("user1", "invalid-token");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Invalid or expired link");
      }
    });

    test("returns error if adding self via token", async () => {
      vi.mocked(friendData.getPendingFriendByToken).mockResolvedValue({
        id: "p1",
        token: "token1",
        userId: "user1",
        expiresAt: new Date(Date.now() + 86400000),
      });

      const result = await friendService.addByToken("user1", "token1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("You cannot add yourself");
      }
    });

    test("success path: creates direct tab when not already friends", async () => {
      vi.mocked(friendData.getPendingFriendByToken).mockResolvedValue({
        id: "p1",
        token: "token1",
        userId: "user2",
        expiresAt: new Date(Date.now() + 86400000),
      });
      vi.mocked(friendData.getDirectTabBetween).mockResolvedValue(null);
      vi.mocked(userData.getDefaultCurrency).mockResolvedValue("USD");
      vi.mocked(tab.createDirect).mockResolvedValue("tab1");

      const result = await friendService.addByToken("user1", "token1");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.friendTabId).toBe("tab1");
      }
      expect(tab.createDirect).toHaveBeenCalledWith("user1", "user2", "USD");
      // The link stays valid for the next person, and its owner hears about it.
      expect(friendData.deletePendingFriendsByUser).not.toHaveBeenCalled();
      expect(notificationService.publishFriendRequestAccepted).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "user2",
          fromUserId: "user1",
          friendTabId: "tab1",
          viaLink: true,
        }),
      );
    });
  });

  describe("previewToken", () => {
    test("never exposes the owner's email", async () => {
      vi.mocked(friendData.getPendingFriendByToken).mockResolvedValue({
        id: "p1",
        token: "token1",
        userId: "user2",
        expiresAt: new Date(Date.now() + 86400000),
      });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user2",
        name: "User 2",
        username: "user2",
        email: "u2@test.com",
        defaultCurrency: "USD",
      });

      const result = await friendService.previewToken("token1");

      expect(result).toMatchObject({ success: true });
      expect(JSON.stringify(result)).not.toContain("u2@test.com");
    });

    test("returns 404 for an unknown token", async () => {
      vi.mocked(friendData.getPendingFriendByToken).mockResolvedValue(null);
      expect(await friendService.previewToken("nope")).toMatchObject({
        success: false,
        status: 404,
      });
    });
  });

  describe("resetInviteToken", () => {
    test("revokes the old links before creating a new one", async () => {
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "User 1",
        username: "user1",
        email: "u1@test.com",
        defaultCurrency: "USD",
      });

      const result = await friendService.resetInviteToken("user1");

      expect(result.success).toBe(true);
      expect(
        vi.mocked(friendData.deletePendingFriendsByUser).mock.invocationCallOrder[0],
      ).toBeLessThan(vi.mocked(friendData.createPendingFriend).mock.invocationCallOrder[0]!);
    });
  });

  describe("poke", () => {
    test("returns error if friendTabId empty", async () => {
      const result = await friendService.poke("user1", "   ");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("friendTabId is required");
      }
    });

    test("returns error if not in direct tab", async () => {
      vi.mocked(friendData.isUserInDirectTab).mockResolvedValue(false);

      const result = await friendService.poke("user1", "tab1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Tab not found or you are not a member");
      }
    });

    test("sends a poke when not rate limited", async () => {
      vi.mocked(friendData.isUserInDirectTab).mockResolvedValue(true);
      vi.mocked(friendData.getOtherMemberOfDirectTab).mockResolvedValue("user2");
      vi.mocked(userData.getById).mockResolvedValue(null);

      const result = await friendService.poke("user1", "tab1");

      expect(result.success).toBe(true);
      expect(notificationService.publishPoke).toHaveBeenCalled();
      expect(consumeCooldown).toHaveBeenCalledWith("poke:user1:tab1", 600);
    });

    test("returns 429 and skips the push during the cooldown", async () => {
      vi.mocked(friendData.isUserInDirectTab).mockResolvedValue(true);
      vi.mocked(friendData.getOtherMemberOfDirectTab).mockResolvedValue("user2");
      vi.mocked(peekCooldown).mockResolvedValueOnce({ allowed: false, retryAfterSec: 300 });

      const result = await friendService.poke("user1", "tab1");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.status).toBe(429);
        expect(result.error).toContain("5 minutes");
      }
      expect(notificationService.publishPoke).not.toHaveBeenCalled();
      expect(consumeCooldown).not.toHaveBeenCalled();
    });

    test("does not start a cooldown when sending fails", async () => {
      vi.mocked(friendData.isUserInDirectTab).mockResolvedValue(true);
      vi.mocked(friendData.getOtherMemberOfDirectTab).mockResolvedValue("user2");
      vi.mocked(notificationService.publishPoke).mockRejectedValueOnce(new Error("queue down"));

      await expect(friendService.poke("user1", "tab1")).rejects.toThrow("queue down");
      expect(consumeCooldown).not.toHaveBeenCalled();
    });

    test("returns 429 when the daily nudge cap is reached", async () => {
      vi.mocked(friendData.isUserInDirectTab).mockResolvedValue(true);
      vi.mocked(friendData.getOtherMemberOfDirectTab).mockResolvedValue("user2");
      vi.mocked(peekRateLimit).mockResolvedValueOnce({ allowed: false, retryAfterSec: 7200 });

      const result = await friendService.poke("user1", "tab1");

      expect(result.success).toBe(false);
      if (!result.success) expect(result.status).toBe(429);
      expect(notificationService.publishPoke).not.toHaveBeenCalled();
      // A rejected nudge must not start the per-friend cooldown.
      expect(consumeCooldown).not.toHaveBeenCalled();
    });
  });

  describe("people in your tabs", () => {
    const sam = { id: "user2", name: "Sam", username: "sam", email: "u2@test.com", defaultCurrency: "USD" };

    test("shows someone from a shared tab, without their email", async () => {
      vi.mocked(friendData.getConnection).mockResolvedValue("member");
      vi.mocked(userData.getById).mockResolvedValue(sam);
      expect(await friendService.getPerson("user1", "user2")).toEqual({
        success: true,
        data: { id: "user2", name: "Sam", username: "sam", canPoke: true },
      });
    });

    test("someone who left a tab is shown but can't be poked", async () => {
      vi.mocked(friendData.getConnection).mockResolvedValue("past");
      vi.mocked(userData.getById).mockResolvedValue(sam);
      expect(await friendService.getPerson("user1", "user2")).toMatchObject({
        data: { canPoke: false },
      });
      expect(await friendService.pokePerson("user1", "user2")).toMatchObject({ status: 404 });
      expect(notificationService.publishPoke).not.toHaveBeenCalled();
    });

    test("strangers and yourself are not found", async () => {
      vi.mocked(friendData.getConnection).mockResolvedValue(null);
      vi.mocked(userData.getById).mockResolvedValue(sam);
      expect(await friendService.getPerson("user1", "user2")).toMatchObject({ status: 404 });
      expect(await friendService.pokePerson("user1", "user2")).toMatchObject({ status: 404 });
      vi.mocked(friendData.getConnection).mockResolvedValue("member");
      expect(await friendService.getPerson("user1", "user1")).toMatchObject({ status: 404 });
      expect(await friendService.pokePerson("user1", "user1")).toMatchObject({ status: 404 });
    });

    test("pokes someone who isn't a friend", async () => {
      vi.mocked(friendData.getConnection).mockResolvedValue("member");
      vi.mocked(friendData.getDirectTabBetween).mockResolvedValue(null);
      expect(await friendService.pokePerson("user1", "user2")).toMatchObject({ success: true });
      expect(notificationService.publishPoke).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "user2", friendTabId: null }),
      );
      expect(consumeCooldown).toHaveBeenCalledWith("poke:user1:user2", 600);
    });

    test("shares the cooldown with pokes from a friend's tab", async () => {
      vi.mocked(friendData.getConnection).mockResolvedValue("member");
      vi.mocked(friendData.getDirectTabBetween).mockResolvedValue("tab1");
      await friendService.pokePerson("user1", "user2");
      expect(consumeCooldown).toHaveBeenCalledWith("poke:user1:tab1", 600);
    });
  });

  describe("sendPaymentReminder", () => {
    test("returns error if friendTabId empty", async () => {
      const result = await friendService.sendPaymentReminder(
        "user1",
        "   ",
        "gentle",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("friendTabId is required");
      }
    });

    test("returns error if not owed", async () => {
      vi.mocked(friendData.isUserInDirectTab).mockResolvedValue(true);
      vi.mocked(tab.getWithMembers).mockResolvedValue({
        id: "t1",
        name: "D",
        currency: "USD",
        isDirect: true,
        archivedAt: null,
        createdAt: new Date(),
        members: [
          {
            userId: "user1",
            role: "member",
            user: { id: "user1", email: "a@a.com", name: "A", username: null },
          },
          {
            userId: "user2",
            role: "member",
            user: { id: "user2", email: "b@b.com", name: "B", username: null },
          },
        ],
        participants: [
          {
            id: "pid-user1",
            kind: "member",
            userId: "user1",
            displayName: "A",
            user: { id: "user1", email: "a@a.com", name: "A", username: null },
          },
          {
            id: "pid-user2",
            kind: "member",
            userId: "user2",
            displayName: "B",
            user: { id: "user2", email: "b@b.com", name: "B", username: null },
          },
        ],
      });
      vi.mocked(friendData.getOtherMemberOfDirectTab).mockResolvedValue("user2");
      vi.mocked(tab.getBalancesForTab).mockResolvedValue([
        {
          participantId: "pid-user1",
          userId: "user1",
          kind: "member",
          displayName: "A",
          amount: -10,
          user: { id: "user1", email: "", name: null, username: null },
        },
      ]);
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "A",
        username: null,
      } as Awaited<ReturnType<typeof userData.getById>>);

      const result = await friendService.sendPaymentReminder(
        "user1",
        "t1",
        "gentle",
      );

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("You are not owed on this tab");
      }
    });

    test("sends reminder when user is owed", async () => {
      vi.mocked(friendData.isUserInDirectTab).mockResolvedValue(true);
      vi.mocked(tab.getWithMembers).mockResolvedValue({
        id: "t1",
        name: "D",
        currency: "USD",
        isDirect: true,
        archivedAt: null,
        createdAt: new Date(),
        members: [
          {
            userId: "user1",
            role: "member",
            user: { id: "user1", email: "a@a.com", name: "A", username: null },
          },
          {
            userId: "user2",
            role: "member",
            user: { id: "user2", email: "b@b.com", name: "B", username: null },
          },
        ],
        participants: [
          {
            id: "pid-user1",
            kind: "member",
            userId: "user1",
            displayName: "A",
            user: { id: "user1", email: "a@a.com", name: "A", username: null },
          },
          {
            id: "pid-user2",
            kind: "member",
            userId: "user2",
            displayName: "B",
            user: { id: "user2", email: "b@b.com", name: "B", username: null },
          },
        ],
      });
      vi.mocked(friendData.getOtherMemberOfDirectTab).mockResolvedValue("user2");
      vi.mocked(tab.getBalancesForTab).mockResolvedValue([
        {
          participantId: "pid-user1",
          userId: "user1",
          kind: "member",
          displayName: "A",
          amount: 24.5,
          user: { id: "user1", email: "", name: null, username: null },
        },
      ]);
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: "Alice",
        username: "alice",
      } as Awaited<ReturnType<typeof userData.getById>>);

      const result = await friendService.sendPaymentReminder(
        "user1",
        "t1",
        "firm",
      );

      expect(result.success).toBe(true);
      expect(notificationService.publishPaymentReminder).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "user2",
          friendTabId: "t1",
          fromUserId: "user1",
          fromUserName: "Alice",
          tone: "firm",
        }),
      );
    });
  });
});
