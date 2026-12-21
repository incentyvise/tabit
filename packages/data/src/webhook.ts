import {
  changeLog,
  db,
  tabMember,
  tabTombstone,
  webhookDelivery,
  webhookSubscription,
} from "db";
import { and, asc, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { createId } from "shared";

export type WebhookSubscriptionRow = typeof webhookSubscription.$inferSelect;
export type WebhookDeliveryRow = typeof webhookDelivery.$inferSelect;

export type WebhookStatus = "active" | "failing" | "disabled";

/** `failing` once a delivery has failed and none has succeeded since. */
export function webhookStatus(
  s: Pick<WebhookSubscriptionRow, "disabledAt" | "failureCount" | "failingSince">,
): WebhookStatus {
  if (s.disabledAt) return "disabled";
  if (s.failingSince || s.failureCount > 0) return "failing";
  return "active";
}

/** How long a membership change keeps a user in a tab's webhook audience. */
export const MEMBERSHIP_AUDIENCE_WINDOW_MS = 10 * 60 * 1000;

export const DEFAULT_WEBHOOK_DELIVERY_RETENTION_DAYS = 14;

export function webhookDeliveryRetentionDays(): number {
  const n = Number(process.env.WEBHOOK_DELIVERY_RETENTION_DAYS);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_WEBHOOK_DELIVERY_RETENTION_DAYS;
}

export const webhook = {
  get: async (clientId: string, userId: string): Promise<WebhookSubscriptionRow | null> => {
    const [row] = await db
      .select()
      .from(webhookSubscription)
      .where(and(eq(webhookSubscription.clientId, clientId), eq(webhookSubscription.userId, userId)))
      .limit(1);
    return row ?? null;
  },

  getById: async (id: string): Promise<WebhookSubscriptionRow | null> => {
    const [row] = await db
      .select()
      .from(webhookSubscription)
      .where(eq(webhookSubscription.id, id))
      .limit(1);
    return row ?? null;
  },

  /**
   * Creates the subscription, or updates its URL. A new subscription takes
   * `secret`; an existing one keeps its own. Saving re-enables a disabled
   * subscription and clears its failure history.
   */
  upsert: async (input: {
    clientId: string;
    userId: string;
    url: string;
    secret: string;
    /** Delivery format; defaults to legacy pings. */
    format?: "legacy" | "v1";
    /** v1 only: subscribed event types; null/omitted = all. */
    events?: string[] | null;
  }): Promise<{ row: WebhookSubscriptionRow; created: boolean }> => {
    const existing = await webhook.get(input.clientId, input.userId);
    const format = input.format ?? "legacy";
    const events = format === "v1" ? (input.events ?? null) : null;
    if (existing) {
      const [row] = await db
        .update(webhookSubscription)
        .set({
          url: input.url,
          format,
          events,
          disabledAt: null,
          disabledReason: null,
          failureCount: 0,
          failingSince: null,
        })
        .where(eq(webhookSubscription.id, existing.id))
        .returning();
      return { row: row!, created: false };
    }
    const [row] = await db
      .insert(webhookSubscription)
      .values({
        id: createId(),
        clientId: input.clientId,
        userId: input.userId,
        url: input.url,
        secret: input.secret,
        format,
        events,
      })
      .onConflictDoNothing()
      .returning();
    if (row) return { row, created: true };
    // Lost a race with a concurrent PUT: behave as an update.
    return webhook.upsert(input);
  },

  setSecret: async (id: string, secret: string): Promise<void> => {
    // A new secret also lifts a disable (e.g. "secret can't be decrypted").
    await db
      .update(webhookSubscription)
      .set({ secret, disabledAt: null, disabledReason: null, failureCount: 0, failingSince: null })
      .where(eq(webhookSubscription.id, id));
  },

  /** Removes a subscription (its pending deliveries drop at processing time). */
  delete: async (clientId: string, userId: string): Promise<string | null> => {
    const [row] = await db
      .delete(webhookSubscription)
      .where(and(eq(webhookSubscription.clientId, clientId), eq(webhookSubscription.userId, userId)))
      .returning({ id: webhookSubscription.id });
    return row?.id ?? null;
  },

  deleteById: async (id: string): Promise<void> => {
    await db.delete(webhookSubscription).where(eq(webhookSubscription.id, id));
  },

  /** Active (not disabled) subscriptions of these users. */
  listActiveForUsers: async (userIds: string[]): Promise<WebhookSubscriptionRow[]> => {
    if (userIds.length === 0) return [];
    return db
      .select()
      .from(webhookSubscription)
      .where(and(inArray(webhookSubscription.userId, userIds), isNull(webhookSubscription.disabledAt)));
  },

  listForUser: async (userId: string): Promise<WebhookSubscriptionRow[]> =>
    db.select().from(webhookSubscription).where(eq(webhookSubscription.userId, userId)),

  markSuccess: async (id: string): Promise<void> => {
    await db
      .update(webhookSubscription)
      .set({ lastSuccessAt: new Date(), failureCount: 0, failingSince: null })
      .where(eq(webhookSubscription.id, id));
  },

  /**
   * Records one failed attempt. `final` marks the end of a delivery's
   * retries, which is what `failureCount` counts. Returns the new state.
   */
  markFailure: async (
    id: string,
    opts: { final: boolean },
  ): Promise<Pick<WebhookSubscriptionRow, "failureCount" | "failingSince"> | null> => {
    const now = new Date();
    const [row] = await db
      .update(webhookSubscription)
      .set({
        lastFailureAt: now,
        failingSince: sql`coalesce(${webhookSubscription.failingSince}, ${now})`,
        ...(opts.final ? { failureCount: sql`${webhookSubscription.failureCount} + 1` } : {}),
      })
      .where(eq(webhookSubscription.id, id))
      .returning({
        failureCount: webhookSubscription.failureCount,
        failingSince: webhookSubscription.failingSince,
      });
    return row ?? null;
  },

  disable: async (id: string, reason: string): Promise<void> => {
    await db
      .update(webhookSubscription)
      .set({ disabledAt: new Date(), disabledReason: reason })
      .where(and(eq(webhookSubscription.id, id), isNull(webhookSubscription.disabledAt)));
  },

  createDelivery: async (input: {
    subscriptionId: string;
    eventId: string;
    tabId: string | null;
  }): Promise<string> => {
    const id = createId();
    await db.insert(webhookDelivery).values({ id, ...input });
    return id;
  },

  updateDelivery: async (
    id: string,
    patch: {
      status?: string;
      attempts?: number;
      lastError?: string | null;
      lastStatusCode?: number | null;
    },
  ): Promise<void> => {
    await db.update(webhookDelivery).set(patch).where(eq(webhookDelivery.id, id));
  },

  deleteDelivery: async (id: string): Promise<void> => {
    await db.delete(webhookDelivery).where(eq(webhookDelivery.id, id));
  },

  /** change_log rows after `afterSeq` with their time, for the sweeper. */
  listUnfannedChanges: async (
    afterSeq: number,
    limit = 1000,
  ): Promise<Array<{ seq: number; tabId: string; createdAt: Date }>> =>
    db
      .select({ seq: changeLog.seq, tabId: changeLog.tabId, createdAt: changeLog.createdAt })
      .from(changeLog)
      .where(gt(changeLog.seq, afterSeq))
      .orderBy(asc(changeLog.seq))
      .limit(limit),

  /** Most recent delivery per subscription, for the admin view. */
  lastDeliveries: async (subscriptionIds: string[]): Promise<Map<string, WebhookDeliveryRow>> => {
    if (subscriptionIds.length === 0) return new Map();
    const rows = await db
      .select()
      .from(webhookDelivery)
      .where(inArray(webhookDelivery.subscriptionId, subscriptionIds))
      .orderBy(desc(webhookDelivery.createdAt))
      .limit(subscriptionIds.length * 20);
    const out = new Map<string, WebhookDeliveryRow>();
    for (const r of rows) if (!out.has(r.subscriptionId)) out.set(r.subscriptionId, r);
    return out;
  },

  /** The newest delivery row of a subscription. */
  latestDelivery: async (subscriptionId: string): Promise<WebhookDeliveryRow | null> => {
    const [row] = await db
      .select()
      .from(webhookDelivery)
      .where(eq(webhookDelivery.subscriptionId, subscriptionId))
      .orderBy(desc(webhookDelivery.createdAt), desc(webhookDelivery.id))
      .limit(1);
    return row ?? null;
  },

  /** Deliveries of a subscription, newest first, keyset-paged on (createdAt, id). */
  listDeliveries: async (
    subscriptionId: string,
    opts: { limit: number; after?: { createdAt: Date; id: string } },
  ): Promise<WebhookDeliveryRow[]> => {
    const keyset = opts.after
      ? or(
          lt(webhookDelivery.createdAt, opts.after.createdAt),
          and(eq(webhookDelivery.createdAt, opts.after.createdAt), lt(webhookDelivery.id, opts.after.id)),
        )
      : undefined;
    return db
      .select()
      .from(webhookDelivery)
      .where(and(eq(webhookDelivery.subscriptionId, subscriptionId), keyset))
      .orderBy(desc(webhookDelivery.createdAt), desc(webhookDelivery.id))
      .limit(opts.limit);
  },

  /** Deletes delivery rows older than the retention window. */
  pruneDeliveries: async (days = webhookDeliveryRetentionDays()): Promise<number> => {
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const deleted = await db
      .delete(webhookDelivery)
      .where(lt(webhookDelivery.createdAt, cutoff))
      .returning({ id: webhookDelivery.id });
    return deleted.length;
  },

  /**
   * Who may hear about a change in a tab: its current members, and people who
   * recently lost access (removed, or the tab was deleted) with the seq of that
   * event. A removed person gets the one ping about their own removal, never
   * pings for later changes (the caller compares the seq).
   */
  tabAudience: async (tabId: string): Promise<{ current: string[]; removed: Map<string, number> }> => {
    const since = new Date(Date.now() - MEMBERSHIP_AUDIENCE_WINDOW_MS);
    const [members, left, tombs] = await Promise.all([
      db.select({ userId: tabMember.userId }).from(tabMember).where(eq(tabMember.tabId, tabId)),
      db
        .select({ userId: changeLog.subjectUserId, seq: changeLog.seq })
        .from(changeLog)
        .where(
          and(
            eq(changeLog.tabId, tabId),
            eq(changeLog.entityType, "membership"),
            eq(changeLog.op, "delete"),
            gt(changeLog.createdAt, since),
          ),
        ),
      db
        .select({ userId: tabTombstone.userId, seq: tabTombstone.seq })
        .from(tabTombstone)
        .where(and(eq(tabTombstone.tabId, tabId), gt(tabTombstone.createdAt, since))),
    ]);
    const current = members.map((m) => m.userId);
    const removed = new Map<string, number>();
    for (const r of [...left, ...tombs]) {
      if (!r.userId || current.includes(r.userId)) continue;
      removed.set(r.userId, Math.max(removed.get(r.userId) ?? 0, r.seq));
    }
    return { current, removed };
  },
};
