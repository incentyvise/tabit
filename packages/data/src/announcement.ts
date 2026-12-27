import { changelogAnnouncement, db, pushSubscription, user, userPreference } from "db";
import { and, desc, eq, exists, isNull, lt, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

export type SentAnnouncement = typeof changelogAnnouncement.$inferSelect;

/** Someone with a device that gets notifications. */
export type AnnouncementCandidate = {
  userId: string;
  timezone: string | null;
  joinedAt: Date;
  /** The two preferences, as saved. */
  seenId: string | null;
  push: string | null;
};

export const announcement = {
  /** Newest first. */
  listSent: (): Promise<SentAnnouncement[]> =>
    db.select().from(changelogAnnouncement).orderBy(desc(changelogAnnouncement.sentAt)),

  /** False when it was sent before, also by someone else at this moment. */
  claim: async (row: { changeId: string; sentBy: string; recipients: number }): Promise<boolean> => {
    const rows = await db
      .insert(changelogAnnouncement)
      .values(row)
      .onConflictDoNothing()
      .returning({ changeId: changelogAnnouncement.changeId });
    return rows.length > 0;
  },

  /** Undo a claim whose notifications couldn't be queued. */
  release: async (changeId: string): Promise<void> => {
    await db.delete(changelogAnnouncement).where(eq(changelogAnnouncement.changeId, changeId));
  },

  /** Everyone a notification can reach, or just `userId`. */
  candidates: (
    keys: { seen: string; push: string },
    userId?: string,
  ): Promise<AnnouncementCandidate[]> => {
    const seen = alias(userPreference, "seen");
    const push = alias(userPreference, "push");
    return db
      .select({
        userId: user.id,
        timezone: user.timezone,
        joinedAt: user.createdAt,
        seenId: seen.value,
        push: push.value,
      })
      .from(user)
      .leftJoin(seen, and(eq(seen.userId, user.id), eq(seen.key, keys.seen)))
      .leftJoin(push, and(eq(push.userId, user.id), eq(push.key, keys.push)))
      .where(
        and(
          userId === undefined ? undefined : eq(user.id, userId),
          or(isNull(user.banned), eq(user.banned, false), lt(user.banExpires, new Date())),
          exists(
            db
              .select({ id: pushSubscription.id })
              .from(pushSubscription)
              .where(eq(pushSubscription.userId, user.id)),
          ),
        ),
      );
  },
};
