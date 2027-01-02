import { changelogAnnouncement, db, pushSubscription, user, userPreference } from "db";
import { and, desc, eq, exists, isNotNull, isNull, lt, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

export type AnnouncementRow = typeof changelogAnnouncement.$inferSelect;

/** Someone with a device that gets notifications. */
export type AnnouncementCandidate = {
  userId: string;
  timezone: string | null;
  joinedAt: Date;
  /** The two preferences, as saved. */
  seenId: string | null;
  push: string | null;
};

type Words = { changeId: string; name: string; text: string };

export const announcement = {
  /** Drafts and published ones, last changed first. */
  list: (): Promise<AnnouncementRow[]> =>
    db.select().from(changelogAnnouncement).orderBy(desc(changelogAnnouncement.updatedAt)),

  /** The one published last. */
  latest: async (): Promise<{ changeId: string; name: string } | null> => {
    const [row] = await db
      .select({ changeId: changelogAnnouncement.changeId, name: changelogAnnouncement.name })
      .from(changelogAnnouncement)
      .where(isNotNull(changelogAnnouncement.publishedAt))
      .orderBy(desc(changelogAnnouncement.publishedAt))
      .limit(1);
    return row ?? null;
  },

  /** False when it's published already, so its words are final. */
  saveDraft: ({ changeId, name, text }: Words): Promise<boolean> =>
    write(changeId, { name, text }),

  /** False when it was published before, also by someone else at this moment. */
  publish: (
    { changeId, name, text }: Words,
    { by, recipients }: { by: string; recipients: number | null },
  ): Promise<boolean> =>
    write(changeId, { name, text, publishedAt: new Date(), publishedBy: by, recipients }),

  /** Back to a draft, when its notifications couldn't be queued. */
  unpublish: async (changeId: string): Promise<void> => {
    await db
      .update(changelogAnnouncement)
      .set({ publishedAt: null, publishedBy: null, recipients: null })
      .where(eq(changelogAnnouncement.changeId, changeId));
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

/** Writes a draft's row, unless it's published. */
async function write(
  changeId: string,
  values: Omit<typeof changelogAnnouncement.$inferInsert, "changeId">,
): Promise<boolean> {
  const set = { ...values, updatedAt: new Date() };
  const rows = await db
    .insert(changelogAnnouncement)
    .values({ changeId, ...set })
    .onConflictDoUpdate({
      target: changelogAnnouncement.changeId,
      set,
      setWhere: isNull(changelogAnnouncement.publishedAt),
    })
    .returning({ changeId: changelogAnnouncement.changeId });
  return rows.length > 0;
}
