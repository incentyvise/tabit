import { db, userPicture } from "db";
import { eq, inArray } from "drizzle-orm";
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
