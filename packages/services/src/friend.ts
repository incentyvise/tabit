import { createShortId, formatAmount, getAppUrl, simplifyDebts } from "shared";
import type { PaymentReminderTone } from "models";
import { tab, friend as friendData, user as userData } from "data";
import { log } from "otel";
import { ok, err, type Result } from "./types.js";
import { notificationService } from "./notification.js";
import {
  createWithUniqueToken,
  inviteLinkExpiry,
  isInviteLinkFresh,
} from "./invite-link.js";
import { consumeCooldown, peekCooldown } from "queue";

/** One payment reminder per friend, however many tabs they owe you in. Pokes have no limit. */
const REMINDER_COOLDOWN_SEC = 60 * 60;

function formatWait(sec: number): string {
  const [n, unit] = sec < 90 ? [sec, "second"] : [Math.ceil(sec / 60), "minute"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** What `debtorId` should pay `userId` in a group, with the debts simplified as the app shows them. */
async function owedInGroup(
  tabId: string,
  currency: string,
  userId: string,
  debtorId: string,
): Promise<number> {
  const balances = await tab.getBalancesForTab(tabId);
  const idOf = (id: string) => balances.find((b) => b.userId === id)?.participantId;
  const from = idOf(debtorId);
  const to = idOf(userId);
  const { transfers } = simplifyDebts(
    balances.map((b) => ({ participantId: b.participantId, amount: b.amount })),
    { currency },
  );
  return (
    transfers.find((t) => t.fromParticipantId === from && t.toParticipantId === to)?.amount ?? 0
  );
}

async function sendPoke(
  userId: string,
  toUserId: string,
  /** Null when they only share group tabs. */
  friendTabId: string | null,
  count: number,
): Promise<Result<void>> {
  const sender = await userData.getById(userId);
  await notificationService.publishPoke({
    userId: toUserId,
    friendTabId,
    fromUserId: userId,
    fromUserName: sender?.name ?? null,
    fromUserUsername: sender?.username ?? null,
    count,
    createdAt: new Date(),
  });

  log("info", `Poke sent ${friendTabId ?? toUserId}`, {
    event: "friend.poke.sent",
    performedById: userId,
    toUserId,
    friendTabId,
    count,
  });
  return ok(undefined);
}

function createFriendToken(userId: string): Promise<string> {
  return createWithUniqueToken(createShortId, (token) =>
    friendData.createPendingFriend(token, userId, inviteLinkExpiry()),
  );
}

function friendInviteUrl(username: string, token: string): string {
  return `${getAppUrl()}/invite?user=${encodeURIComponent(username)}&qr=${encodeURIComponent(token)}`;
}

export const friendService = {
  getPendingRequests: async (userId: string) => {
    const requests = await friendData.getPendingRequests(userId);
    return ok({
      requests: requests.map((r) => ({
        id: r.id,
        fromUserId: r.fromUserId,
        fromUserUsername: r.fromUserUsername,
        fromUserName: r.fromUserName,
        createdAt: r.createdAt,
      })),
    });
  },

  sendRequest: async (
    userId: string,
    username: string,
  ): Promise<Result<void>> => {
    const trimmed = username.trim();
    if (!trimmed) {
      return err("Username is required", 400);
    }

    const targetUser = await userData.getByUsername(trimmed);
    if (!targetUser) {
      return err("User not found", 404);
    }

    if (targetUser.id === userId) {
      return err("You cannot add yourself", 400);
    }

    const existingDirectTab = await friendData.getDirectTabBetween(userId, targetUser.id);
    if (existingDirectTab) {
      return err("You are already friends with this person", 400);
    }

    const hasExistingRequest = await friendData.checkExistingRequest(userId, targetUser.id);
    if (hasExistingRequest) {
      return err("Friend request already sent", 400);
    }

    const hasReverseRequest = await friendData.checkReverseRequest(targetUser.id, userId);
    if (hasReverseRequest) {
      return err(
        "You have a pending request from this person - accept it from your friend requests",
        400,
      );
    }

    const { id: requestId, createdAt } = await friendData.createRequest(userId, targetUser.id);
    const sender = await userData.getById(userId);

    await notificationService.publishFriendRequest({
      userId: targetUser.id,
      requestId,
      fromUserId: userId,
      fromUserName: sender?.name ?? null,
      fromUserUsername: sender?.username ?? null,
      createdAt,
    });

    log("info", `Friend request sent ${requestId}`, {
      event: "friend.request.sent",
      requestId,
      performedById: userId,
      toUserId: targetUser.id,
    });
    return ok(undefined);
  },

  acceptRequest: async (
    requestId: string,
    userId: string,
  ): Promise<Result<{ friendTabId: string }>> => {
    const req = await friendData.getRequestByIdAndToUser(requestId, userId);
    if (!req) {
      return err("Request not found or already handled", 404);
    }

    await friendData.updateRequestStatus(requestId, "accepted");
    const currency = await userData.getDefaultCurrency(userId);
    const friendTabId = await tab.createDirect(userId, req.fromUserId, currency);

    const accepter = await userData.getById(userId);
    await notificationService.publishFriendRequestAccepted({
      userId: req.fromUserId,
      requestId,
      friendTabId,
      fromUserId: userId,
      fromUserName: accepter?.name ?? null,
      fromUserUsername: accepter?.username ?? null,
      createdAt: new Date(),
    });

    log("info", `Friend request accepted ${requestId}`, {
      event: "friend.request.accepted",
      requestId,
      performedById: userId,
      fromUserId: req.fromUserId,
      friendTabId,
    });
    return ok({ friendTabId });
  },

  rejectRequest: async (
    requestId: string,
    userId: string,
  ): Promise<Result<void>> => {
    await friendData.updateRequestStatusForToUser(requestId, userId, "rejected");
    log("info", `Friend request rejected ${requestId}`, {
      event: "friend.request.rejected",
      requestId,
      performedById: userId,
    });
    return ok(undefined);
  },

  getInviteToken: async (
    userId: string,
  ): Promise<Result<{ token: string; url: string }>> => {
    const username = (await userData.getById(userId))?.username;
    if (!username) {
      return err("Set a username first", 400);
    }

    const existing = await friendData.getPendingFriendByUser(userId);
    const token =
      existing && existing.token.length <= 8 && isInviteLinkFresh(existing.expiresAt)
        ? existing.token
        : await createFriendToken(userId);
    return ok({ token, url: friendInviteUrl(username, token) });
  },

  /** Kills the user's friend links / QR codes and returns a new one. */
  resetInviteToken: async (
    userId: string,
  ): Promise<Result<{ token: string; url: string }>> => {
    const username = (await userData.getById(userId))?.username;
    if (!username) {
      return err("Set a username first", 400);
    }

    await friendData.deletePendingFriendsByUser(userId);
    const token = await createFriendToken(userId);
    log("info", `Friend link reset ${userId}`, {
      event: "friend.invite_link.reset",
      performedById: userId,
    });
    return ok({ token, url: friendInviteUrl(username, token) });
  },

  /** Public: who a friend link belongs to, shown before signing up. */
  previewToken: async (
    token: string,
  ): Promise<
    Result<{ user: { id: string; name: string | null; username: string | null } }>
  > => {
    const pending = await friendData.getPendingFriendByToken(token);
    const owner = pending ? await userData.getById(pending.userId) : null;
    if (!owner) {
      return err("Invalid or expired link", 404);
    }
    // Public endpoint: never include the email.
    return ok({
      user: { id: owner.id, name: owner.name, username: owner.username },
    });
  },

  addByToken: async (
    userId: string,
    token: string,
  ): Promise<Result<{ friendTabId: string; alreadyFriends?: boolean }>> => {
    const trimmed = token?.trim();
    if (!trimmed) {
      return err("Invalid token", 400);
    }

    const pending = await friendData.getPendingFriendByToken(trimmed);
    if (!pending) {
      return err("Invalid or expired link", 400);
    }

    if (pending.userId === userId) {
      return err("You cannot add yourself", 400);
    }

    const existingDirectTab = await friendData.getDirectTabBetween(userId, pending.userId);
    if (existingDirectTab) {
      log("info", `Friend already exists ${existingDirectTab}`, {
        event: "friend.token.existing",
        performedById: userId,
        ownerUserId: pending.userId,
        friendTabId: existingDirectTab,
      });
      return ok({ friendTabId: existingDirectTab, alreadyFriends: true });
    }

    const currency = await userData.getDefaultCurrency(userId);
    const friendTabId = await tab.createDirect(userId, pending.userId, currency);

    const joiner = await userData.getById(userId);
    await notificationService.publishFriendRequestAccepted({
      userId: pending.userId,
      requestId: pending.id,
      friendTabId,
      fromUserId: userId,
      fromUserName: joiner?.name ?? null,
      fromUserUsername: joiner?.username ?? null,
      viaLink: true,
      createdAt: new Date(),
    });

    log("info", `Friend added by token ${friendTabId}`, {
      event: "friend.token.added",
      performedById: userId,
      ownerUserId: pending.userId,
      friendTabId,
    });
    return ok({ friendTabId });
  },

  searchUsers: async (
    userId: string,
    query: string,
    includeFriends: boolean,
  ): Promise<Result<Array<{ id: string; username: string | null; name: string | null }>>> => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length < 3) {
      return ok([]);
    }

    let excludeUserIds = [userId];
    if (!includeFriends) {
      const tabIds = await friendData.getDirectTabIdsForUser(userId);
      for (const tabId of tabIds) {
        const other = await friendData.getOtherMemberOfDirectTab(tabId, userId);
        if (other) excludeUserIds.push(other);
      }
    }

    const users = await friendData.searchUsers(trimmed, [...new Set(excludeUserIds)], 10);
    const filtered = users.filter((u) => u.id !== userId);
    return ok(filtered);
  },

  getFriends: async (userId: string) => {
    const friends = await tab.getDirectTabsForUser(userId);
    return ok({ friends });
  },

  /** Someone the user shares a tab with, whether or not they are friends. */
  getPerson: async (
    userId: string,
    otherUserId: string,
  ): Promise<
    Result<{ id: string; name: string | null; username: string | null; canPoke: boolean }>
  > => {
    const connection =
      otherUserId === userId ? null : await friendData.getConnection(userId, otherUserId);
    const person = connection ? await userData.getById(otherUserId) : null;
    if (!person) return err("Person not found", 404);
    // Never include the email.
    return ok({
      id: person.id,
      name: person.name,
      username: person.username,
      canPoke: connection === "member",
    });
  },

  /** Pokes someone in any tab of the user; they don't have to be friends. */
  pokePerson: async (
    userId: string,
    otherUserId: string,
    count = 1,
  ): Promise<Result<void>> => {
    if (
      otherUserId === userId ||
      (await friendData.getConnection(userId, otherUserId)) !== "member"
    ) {
      return err("You can only poke people in your tabs", 404);
    }
    const friendTabId = await friendData.getDirectTabBetween(userId, otherUserId);
    return sendPoke(userId, otherUserId, friendTabId, count);
  },

  poke: async (
    userId: string,
    friendTabId: string,
    count = 1,
  ): Promise<Result<void>> => {
    const trimmed = friendTabId.trim();
    if (!trimmed) {
      return err("friendTabId is required", 400);
    }

    const isInTab = await friendData.isUserInDirectTab(trimmed, userId);
    if (!isInTab) {
      return err("Tab not found or you are not a member", 404);
    }

    const friendUserId = await friendData.getOtherMemberOfDirectTab(trimmed, userId);
    if (!friendUserId) {
      return err("Friend not found", 404);
    }

    return sendPoke(userId, friendUserId, trimmed, count);
  },

  sendPaymentReminder: async (
    userId: string,
    friendTabId: string,
    tone: PaymentReminderTone,
    /** A group both are in, to remind them of what they owe there instead. */
    groupTabId?: string,
  ): Promise<Result<void>> => {
    const trimmed = friendTabId.trim();
    if (!trimmed) {
      return err("friendTabId is required", 400);
    }

    const isInTab = await friendData.isUserInDirectTab(trimmed, userId);
    if (!isInTab) {
      return err("Tab not found or you are not a member", 404);
    }

    const tabData = await tab.getWithMembers(trimmed);
    if (!tabData?.isDirect) {
      return err("Only direct tabs support payment reminders", 400);
    }

    const friendUserId = await friendData.getOtherMemberOfDirectTab(
      trimmed,
      userId,
    );
    if (!friendUserId) {
      return err("Friend not found", 404);
    }

    let group: { id: string; name: string } | undefined;
    let owed: number;
    let currency = tabData.currency;
    if (groupTabId) {
      const groupData = await tab.getWithMembers(groupTabId);
      const isMember = (id: string) => groupData?.members.some((m) => m.userId === id) ?? false;
      if (!groupData || groupData.isDirect || !isMember(userId)) {
        return err("Tab not found or you are not a member", 404);
      }
      if (!isMember(friendUserId)) {
        return err("This friend is not in the tab any more", 400);
      }
      group = { id: groupData.id, name: groupData.name };
      currency = groupData.currency;
      owed = await owedInGroup(groupData.id, currency, userId, friendUserId);
    } else {
      const balances = await tab.getBalancesForTab(trimmed);
      const mine = balances.find((b) => b.userId === userId);
      owed = mine?.amount ?? 0;
      if (mine === undefined && balances.length === 1) {
        const only = balances[0];
        if (only && only.userId !== userId) {
          owed = -only.amount;
        }
      }
    }
    if (owed <= 0) {
      return err("You are not owed on this tab", 400);
    }

    // Counted only once it's sent, so a failed one can be tried again.
    const cooldownKey = `reminder:${userId}:${trimmed}`;
    const cooldown = await peekCooldown(cooldownKey);
    if (!cooldown.allowed) {
      return err(
        `You already reminded this friend. Try again in ${formatWait(cooldown.retryAfterSec)}.`,
        429,
      );
    }

    const sender = await userData.getById(userId);
    const amountDisplay = formatAmount(owed, currency ?? "USD");

    await notificationService.publishPaymentReminder({
      userId: friendUserId,
      friendTabId: trimmed,
      fromUserId: userId,
      fromUserName: sender?.name ?? null,
      fromUserUsername: sender?.username ?? null,
      tone,
      amountDisplay,
      groupTabId: group?.id,
      groupName: group?.name,
      createdAt: new Date(),
    });
    await consumeCooldown(cooldownKey, REMINDER_COOLDOWN_SEC);

    log("info", `Payment reminder sent ${trimmed}`, {
      event: "friend.payment_reminder.sent",
      performedById: userId,
      toUserId: friendUserId,
      friendTabId: trimmed,
      groupTabId: group?.id,
      tone,
    });
    return ok(undefined);
  },
};
