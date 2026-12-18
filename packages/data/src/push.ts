import { db, pushSubscription } from "db";
import { eq, and } from "drizzle-orm";

export const push = {
  insert: async (params: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string | null;
  }): Promise<void> => {
    const { endpoint, ...rest } = params;
    // An endpoint is one browser. Whoever signed in there last owns it, and the
    // newest rows are the devices still in use (the app registers on launch).
    const current = { ...rest, createdAt: new Date() };
    await db
      .insert(pushSubscription)
      .values({ endpoint, ...current })
      .onConflictDoUpdate({ target: pushSubscription.endpoint, set: current });
  },

  deleteByUserAndEndpoint: async (
    userId: string,
    endpoint: string,
  ): Promise<void> => {
    await db
      .delete(pushSubscription)
      .where(
        and(
          eq(pushSubscription.userId, userId),
          eq(pushSubscription.endpoint, endpoint),
        ),
      );
  },

  countByUserId: async (userId: string): Promise<number> => {
    const rows = await db
      .select({ id: pushSubscription.id })
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, userId));
    return rows.length;
  },
};
