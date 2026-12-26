import { tabInvite as tabInviteData, tab, user } from "data";
import { log } from "otel";
import { getAppUrl } from "shared";
import { notificationService } from "./notification.js";
import { ok, err, type Result } from "./types.js";
import {
  createWithUniqueToken,
  inviteLinkExpiry,
  isInviteLinkFresh,
} from "./invite-link.js";

export type TabInvitePreview = {
  tab: { id: string; name: string };
  creator: { id: string; name: string | null; username: string | null };
  tabId: string;
  memberCount: number;
  /** A few member ids, only used to draw avatars. */
  memberUserIds: string[];
};

const PREVIEW_AVATARS = 4;

function tabInviteUrl(token: string): string {
  return `${getAppUrl()}/invite?type=tab&token=${encodeURIComponent(token)}`;
}

function createTabInviteToken(tabId: string, userId: string): Promise<string> {
  return createWithUniqueToken(tabInviteData.generateToken, (token) =>
    tabInviteData.createPendingInvite({
      token,
      tabId,
      createdByUserId: userId,
      expiresAt: inviteLinkExpiry(),
    }),
  );
}

export const tabInviteService = {
  /** Public: what a signed-out visitor sees before joining. */
  getByToken: async (token: string): Promise<Result<TabInvitePreview>> => {
    const pending = await tabInviteData.getPendingByToken(token);
    if (!pending) {
      return err("Invalid or expired link", 404);
    }

    const [tabRow, creator, members] = await Promise.all([
      tabInviteData.getTabById(pending.tabId),
      tabInviteData.getUserById(pending.createdByUserId),
      tabInviteData.getMembers(pending.tabId),
    ]);

    if (!tabRow || !creator) {
      return err("Tab or creator not found", 404);
    }

    return ok({
      tab: tabRow,
      creator,
      tabId: pending.tabId,
      memberCount: members.length,
      memberUserIds: members.slice(0, PREVIEW_AVATARS).map((m) => m.userId),
    });
  },

  joinByToken: async (
    userId: string,
    token: string,
  ): Promise<Result<{ tabId: string; alreadyMember?: boolean }>> => {
    const pending = await tabInviteData.getPendingInviteByToken(token);
    if (!pending) {
      return err("Invalid or expired link", 404);
    }

    const existing = await tabInviteData.isMember(pending.tabId, userId);
    if (existing) {
      log("info", `Tab join skipped (already member) ${pending.tabId}`, {
        event: "tab.join.already_member",
        userId,
        tabId: pending.tabId,
      });
      return ok({ tabId: pending.tabId, alreadyMember: true });
    }

    await addUserToTabAndCreateFriendships(userId, pending.tabId);
    await publishTabInviteAcceptedNotification(userId, pending.id, {
      tabId: pending.tabId,
      fromUserId: pending.createdByUserId,
    });
    log("info", `Tab joined by token ${pending.tabId}`, {
      event: "tab.joined",
      userId,
      tabId: pending.tabId,
    });
    return ok({ tabId: pending.tabId });
  },

  getToken: async (
    userId: string,
    tabId: string,
  ): Promise<Result<{ url: string }>> => {
    const isMember = await tabInviteData.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member of this tab", 403);
    }

    const existing = await tabInviteData.getExistingPendingByTabAndCreator(
      tabId,
      userId,
    );
    const token =
      existing && isInviteLinkFresh(existing.expiresAt)
        ? existing.token
        : await createTabInviteToken(tabId, userId);
    return ok({ url: tabInviteUrl(token) });
  },

  /** Kills every link of the tab (each member has their own) and returns a new one. */
  resetToken: async (
    userId: string,
    tabId: string,
  ): Promise<Result<{ url: string }>> => {
    const isMember = await tabInviteData.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member of this tab", 403);
    }

    await tabInviteData.deletePendingInvitesByTab(tabId);
    const token = await createTabInviteToken(tabId, userId);
    log("info", `Tab invite links reset ${tabId}`, {
      event: "tab.invite_link.reset",
      userId,
      tabId,
    });
    return ok({ url: tabInviteUrl(token) });
  },

  getPendingRequests: async (userId: string) => {
    const rows = await tabInviteData.getPendingRequests(userId);
    return ok({
      requests: rows.map((r) => ({
        id: r.id,
        tabId: r.tabId,
        fromUserId: r.fromUserId,
        tabName: r.tabName,
        fromUserName: r.fromUserName,
        fromUserUsername: r.fromUserUsername,
        createdAt: r.createdAt,
      })),
    });
  },

  sendRequest: async (
    userId: string,
    tabId: string,
    username: string,
  ): Promise<Result<void>> => {
    const isMember = await tabInviteData.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member of this tab", 403);
    }

    const targetUser = await user.getByUsername(username.trim().toLowerCase());
    if (!targetUser) {
      return err("User not found", 404);
    }

    if (targetUser.id === userId) {
      return err("You cannot invite yourself", 400);
    }

    const existingMember = await tabInviteData.isMember(tabId, targetUser.id);
    if (existingMember) {
      return err("User is already a member", 400);
    }

    const existingRequest = await tabInviteData.checkExistingRequest(
      tabId,
      targetUser.id,
    );
    if (existingRequest) {
      return err("Invite already sent", 400);
    }

    const [tabRow, fromUser] = await Promise.all([
      tabInviteData.getTabById(tabId),
      tabInviteData.getUserById(userId),
    ]);

    const inserted = await tabInviteData.createRequest({
      tabId,
      fromUserId: userId,
      toUserId: targetUser.id,
    });

    await notificationService.publishTabInvite({
      userId: targetUser.id,
      requestId: inserted.id,
      tabId,
      tabName: tabRow?.name ?? "Tab",
      fromUserId: userId,
      fromUserName: fromUser?.name ?? null,
      fromUserUsername: fromUser?.username ?? null,
      createdAt: inserted.createdAt,
    });

    log("info", `Tab invite sent ${tabId}`, {
      event: "tab.invite.sent",
      requestId: inserted.id,
      tabId,
      fromUserId: userId,
      toUserId: targetUser.id,
    });
    return ok(undefined);
  },

  acceptRequest: async (
    userId: string,
    requestId: string,
  ): Promise<Result<{ tabId: string; alreadyMember?: boolean }>> => {
    const req = await tabInviteData.getRequestByIdAndToUser(requestId, userId);
    if (!req) {
      return err("Request not found or already handled", 404);
    }

    const existing = await tabInviteData.isMember(req.tabId, userId);
    if (existing) {
      await tabInviteData.updateRequestStatus(requestId, "accepted");
      await publishTabInviteAcceptedNotification(userId, requestId, req);
      log("info", `Tab invite accepted (already member) ${req.tabId}`, {
        event: "tab.invite.accepted_already_member",
        requestId,
        userId,
        tabId: req.tabId,
      });
      return ok({ tabId: req.tabId, alreadyMember: true });
    }

    await addUserToTabAndCreateFriendships(userId, req.tabId);
    await tabInviteData.updateRequestStatus(requestId, "accepted");
    await publishTabInviteAcceptedNotification(userId, requestId, req);
    log("info", `Tab invite accepted ${req.tabId}`, {
      event: "tab.invite.accepted",
      requestId,
      userId,
      tabId: req.tabId,
    });
    return ok({ tabId: req.tabId });
  },

  rejectRequest: async (
    userId: string,
    requestId: string,
  ): Promise<Result<void>> => {
    const req = await tabInviteData.getRequestByIdAndToUser(requestId, userId);
    if (!req) {
      return err("Request not found or already handled", 404);
    }

    await tabInviteData.updateRequestStatus(requestId, "rejected");
    log("info", `Tab invite rejected ${req.tabId}`, {
      event: "tab.invite.rejected",
      requestId,
      userId,
      tabId: req.tabId,
    });
    return ok(undefined);
  },
};

async function addUserToTabAndCreateFriendships(
  userId: string,
  tabId: string,
): Promise<void> {
  const members = await tabInviteData.getMembers(tabId);
  const newUser = await user.getById(userId);
  const currency = newUser?.defaultCurrency ?? "USD";

  await tab.addMember(tabId, userId, "member");

  for (const m of members) {
    if (m.userId !== userId) {
      await tab.createDirect(userId, m.userId, currency);
    }
  }
}

async function publishTabInviteAcceptedNotification(
  accepterUserId: string,
  requestId: string,
  req: { tabId: string; fromUserId: string },
): Promise<void> {
  const [tabRow, accepter] = await Promise.all([
    tabInviteData.getTabById(req.tabId),
    tabInviteData.getUserById(accepterUserId),
  ]);

  await notificationService.publishTabInviteAccepted({
    userId: req.fromUserId,
    requestId,
    tabId: req.tabId,
    tabName: tabRow?.name ?? "Tab",
    fromUserId: accepterUserId,
    fromUserName: accepter?.name ?? null,
    fromUserUsername: accepter?.username ?? null,
    createdAt: new Date(),
  });
}
