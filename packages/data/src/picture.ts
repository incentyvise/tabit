import { db, friendRequest, tabInviteRequest, tabMember, tabParticipant, userPicture } from "db";
import { and, eq, inArray } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { createFullId } from "shared";

export const picture = {
  /** Picture ids of the given users who have one, by user id. */
  getIds: async (userIds: string[]): Promise<Record<string, string>> => {
    if (userIds.length === 0) return {};
    const rows = await db
      .select({ userId: userPicture.userId, id: userPicture.id })
      .from(userPicture)
      .where(inArray(userPicture.userId, userIds));
    return Object.fromEntries(rows.map((r) => [r.userId, r.id]));
  },

  /**
   * Everyone whose app may be showing this user's face: the user, the members of
   * every tab they are or were in, and the other side of a waiting request.
   */
  getViewerIds: async (userId: string): Promise<string[]> => {
    const rows = await union(
      db
        .select({ userId: tabMember.userId })
        .from(tabMember)
        .where(
          inArray(
            tabMember.tabId,
            // People who left keep their participant, and their entries still show them.
            union(
              db.select({ tabId: tabMember.tabId }).from(tabMember).where(eq(tabMember.userId, userId)),
              db
                .select({ tabId: tabParticipant.tabId })
                .from(tabParticipant)
                .where(eq(tabParticipant.userId, userId)),
            ),
          ),
        ),
      db
        .select({ userId: friendRequest.toUserId })
        .from(friendRequest)
        .where(and(eq(friendRequest.fromUserId, userId), eq(friendRequest.status, "pending"))),
      db
        .select({ userId: friendRequest.fromUserId })
        .from(friendRequest)
        .where(and(eq(friendRequest.toUserId, userId), eq(friendRequest.status, "pending"))),
      db
        .select({ userId: tabInviteRequest.toUserId })
        .from(tabInviteRequest)
        .where(and(eq(tabInviteRequest.fromUserId, userId), eq(tabInviteRequest.status, "pending"))),
      db
        .select({ userId: tabInviteRequest.fromUserId })
        .from(tabInviteRequest)
        .where(and(eq(tabInviteRequest.toUserId, userId), eq(tabInviteRequest.status, "pending"))),
    );
    return [...new Set([userId, ...rows.map((r) => r.userId)])];
  },

  getData: async (id: string): Promise<Uint8Array | null> => {
    const [row] = await db
      .select({ data: userPicture.data })
      .from(userPicture)
      .where(eq(userPicture.id, id))
      .limit(1);
    return row?.data ?? null;
  },

  /** Replaces the user's picture and returns the new one's id. */
  set: async (userId: string, data: Uint8Array): Promise<string> => {
    const next = { id: createFullId(), data, createdAt: new Date() };
    await db
      .insert(userPicture)
      .values({ userId, ...next })
      .onConflictDoUpdate({ target: userPicture.userId, set: next });
    return next.id;
  },

  remove: async (userId: string): Promise<void> => {
    await db.delete(userPicture).where(eq(userPicture.userId, userId));
  },
};
