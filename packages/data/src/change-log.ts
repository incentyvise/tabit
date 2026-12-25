import { AsyncLocalStorage } from "node:async_hooks";
import { changeLog, changeLogMeta, db, tab as tabTable, tabTombstone } from "db";
import { and, asc, eq, gt, inArray, isNotNull, lt, lte, max, ne, or, sql } from "drizzle-orm";

/** A database or transaction handle (existing code casts transactions to `typeof db`). */
export type DbClient = typeof db;

export type ChangeEntityType = "expense" | "settlement" | "tab" | "membership";
export type ChangeOp = "upsert" | "delete";

export type ChangeRow = {
  tabId: string;
  entityType: ChangeEntityType;
  entityId: string;
  op: ChangeOp;
  /** membership rows: the user who joined or lost access. */
  subjectUserId?: string | null;
};

/** Default retention for `change_log` rows, in days (`CHANGE_LOG_RETENTION_DAYS`). */
export const DEFAULT_CHANGE_LOG_RETENTION_DAYS = 90;

export function changeLogRetentionDays(): number {
  const n = Number(process.env.CHANGE_LOG_RETENTION_DAYS);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_CHANGE_LOG_RETENTION_DAYS;
}

type Pending = { tabIds: Set<string>; maxSeq: number; seqs: number[] };
const pendingStore = new AsyncLocalStorage<Pending>();

export type ChangesCommitted = { tabIds: string[]; seq: number; seqs: number[] };
type CommittedListener = (e: ChangesCommitted) => void | Promise<void>;
const listeners = new Set<CommittedListener>();

/**
 * Subscribes to "changes were committed" (used to enqueue webhook fan-out).
 * Fired after the transaction that wrote them commits, never for a rollback.
 */
export function onChangesCommitted(listener: CommittedListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function announce(e: ChangesCommitted): void {
  if (e.tabIds.length === 0) return;
  for (const l of listeners) {
    try {
      const r = l(e);
      if (r && typeof (r as Promise<void>).catch === "function") {
        (r as Promise<void>).catch(() => {});
      }
    } catch {
      /* listeners must not break the mutation; the sweeper re-enqueues */
    }
  }
}

/**
 * Runs `fn` in a database transaction and announces the change-log rows it
 * wrote once (and only if) the transaction commits.
 */
export async function changeTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
  const pending: Pending = { tabIds: new Set(), maxSeq: 0, seqs: [] };
  const result = await pendingStore.run(pending, () =>
    db.transaction((tx) => fn(tx as unknown as DbClient)),
  );
  announce({ tabIds: [...pending.tabIds], seq: pending.maxSeq, seqs: pending.seqs });
  return result;
}

/**
 * Writes change-log rows with the given client. Pass the transaction the
 * mutation runs in so the rows commit or roll back with it. Returns the
 * highest seq written (null when nothing was written).
 *
 * An archived tab with a new, changed or deleted expense or settlement comes
 * back: every writer goes through here, so money can't hide in the archive.
 */
export async function recordChanges(
  client: DbClient,
  rows: ChangeRow[],
): Promise<number | null> {
  const seen = new Set<string>();
  const unique = rows.filter((r) => {
    const key = `${r.tabId}|${r.entityType}|${r.entityId}|${r.op}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (unique.length === 0) return null;

  const inserted = await client
    .insert(changeLog)
    .values(
      unique.map((r) => ({
        tabId: r.tabId,
        entityType: r.entityType,
        entityId: r.entityId,
        op: r.op,
        subjectUserId: r.subjectUserId ?? null,
      })),
    )
    .returning({ seq: changeLog.seq });
  const maxSeq = Math.max(...inserted.map((i) => i.seq));

  const pending = pendingStore.getStore();
  if (pending) {
    for (const r of unique) pending.tabIds.add(r.tabId);
    pending.maxSeq = Math.max(pending.maxSeq, maxSeq);
    pending.seqs.push(...inserted.map((i) => i.seq));
  } else {
    // Not inside changeTransaction: the statement committed on its own.
    announce({
      tabIds: [...new Set(unique.map((r) => r.tabId))],
      seq: maxSeq,
      seqs: inserted.map((i) => i.seq),
    });
  }

  const entryTabIds = [
    ...new Set(
      unique
        .filter((r) => r.entityType === "expense" || r.entityType === "settlement")
        .map((r) => r.tabId),
    ),
  ];
  if (entryTabIds.length === 0) return maxSeq;
  // After the insert above, whose foreign key waits for an archive in progress
  // (`tab.archive` locks the row), so its result is visible here.
  const reopened = await client
    .update(tabTable)
    .set({ archivedAt: null })
    .where(and(inArray(tabTable.id, entryTabIds), isNotNull(tabTable.archivedAt)))
    .returning({ id: tabTable.id });
  const reopenedSeq = await recordChanges(
    client,
    reopened.map((t) => ({ tabId: t.id, entityType: "tab", entityId: t.id, op: "upsert" })),
  );
  return reopenedSeq ?? maxSeq;
}

/**
 * Announces a change the database trigger recorded (membership joins and
 * leaves), so webhooks fire straight away instead of waiting for the sweeper.
 * Call it after the write has committed.
 */
export async function announceTabChanged(tabId: string, client: DbClient = db): Promise<void> {
  const [row] = await client
    .select({ v: max(changeLog.seq) })
    .from(changeLog)
    .where(eq(changeLog.tabId, tabId));
  const [tomb] = await client
    .select({ v: max(tabTombstone.seq) })
    .from(tabTombstone)
    .where(eq(tabTombstone.tabId, tabId));
  const seq = Math.max(row?.v ?? 0, tomb?.v ?? 0);
  if (seq) announce({ tabIds: [tabId], seq, seqs: [seq] });
}

/** Highest seq in the log (0 when empty). Includes tombstones. */
export async function getHeadSeq(client: DbClient = db): Promise<number> {
  const [a] = await client.select({ v: max(changeLog.seq) }).from(changeLog);
  const [b] = await client.select({ v: max(tabTombstone.seq) }).from(tabTombstone);
  return Math.max(a?.v ?? 0, b?.v ?? 0);
}

/** Highest seq removed by pruning. Cursors below it are expired. */
export async function getPrunedThroughSeq(client: DbClient = db): Promise<number> {
  const [row] = await client
    .select({ v: changeLogMeta.prunedThroughSeq })
    .from(changeLogMeta)
    .where(eq(changeLogMeta.id, "main"));
  return row?.v ?? 0;
}

export type RawChange = {
  seq: number;
  tabId: string;
  entityType: ChangeEntityType;
  entityId: string;
  op: ChangeOp | "tab_deleted";
  subjectUserId: string | null;
  /** When the writing transaction started (`now()`), the same instant a new row's own `createdAt` has. */
  createdAt: Date;
};

/**
 * Raw feed rows after `afterSeq` that a user may learn about: rows of tabs
 * they are currently a member of, membership rows about them, and tombstones
 * of tabs they were in. Ordered by seq.
 */
export async function listChangesForUser(input: {
  userId: string;
  afterSeq: number;
  limit: number;
  tabIds?: string[];
  /** Tabs the user is a member of right now. */
  memberTabIds: string[];
}): Promise<RawChange[]> {
  const { userId, afterSeq, limit, tabIds, memberTabIds } = input;
  const visibleTabs = tabIds ? memberTabIds.filter((t) => tabIds.includes(t)) : memberTabIds;

  const own = and(eq(changeLog.entityType, "membership"), eq(changeLog.subjectUserId, userId));
  // Other people's joins and leaves are not the caller's business.
  const inMemberTabs =
    visibleTabs.length > 0
      ? and(inArray(changeLog.tabId, visibleTabs), ne(changeLog.entityType, "membership"))
      : undefined;
  const scope = inMemberTabs ? or(inMemberTabs, own)! : own;
  const tabFilter = tabIds ? and(scope, inArray(changeLog.tabId, tabIds)) : scope;

  const rows = await db
    .select()
    .from(changeLog)
    .where(and(gt(changeLog.seq, afterSeq), tabFilter))
    .orderBy(asc(changeLog.seq))
    .limit(limit);

  const tombstones = await db
    .select()
    .from(tabTombstone)
    .where(
      and(
        gt(tabTombstone.seq, afterSeq),
        eq(tabTombstone.userId, userId),
        ...(tabIds ? [inArray(tabTombstone.tabId, tabIds)] : []),
      ),
    )
    .orderBy(asc(tabTombstone.seq))
    .limit(limit);

  const merged: RawChange[] = [
    ...rows.map((r) => ({
      seq: r.seq,
      tabId: r.tabId,
      entityType: r.entityType as ChangeEntityType,
      entityId: r.entityId,
      op: r.op as ChangeOp,
      subjectUserId: r.subjectUserId,
      createdAt: r.createdAt,
    })),
    ...tombstones.map((t) => ({
      seq: t.seq,
      tabId: t.tabId,
      entityType: "tab" as const,
      entityId: t.tabId,
      op: "tab_deleted" as const,
      subjectUserId: t.userId,
      createdAt: t.createdAt,
    })),
  ];
  merged.sort((a, b) => a.seq - b.seq);
  return merged.slice(0, limit);
}

/**
 * Deletes feed rows older than the retention window and records how far
 * pruning got, so cursors below that point report `cursor_expired`.
 */
export async function pruneChangeLog(retentionDays = changeLogRetentionDays()): Promise<number> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  return db.transaction(async (tx) => {
    const deleted = await tx
      .delete(changeLog)
      .where(lt(changeLog.createdAt, cutoff))
      .returning({ seq: changeLog.seq });
    await tx.delete(tabTombstone).where(lt(tabTombstone.createdAt, cutoff));
    if (deleted.length > 0) {
      const top = Math.max(...deleted.map((d) => d.seq));
      await tx
        .insert(changeLogMeta)
        .values({ id: "main", prunedThroughSeq: top })
        .onConflictDoUpdate({
          target: changeLogMeta.id,
          set: { prunedThroughSeq: sql`greatest(${changeLogMeta.prunedThroughSeq}, ${top})` },
        });
    }
    return deleted.length;
  });
}

/** Rows after `afterSeq`, for the webhook sweeper. */
export async function listChangesAfter(
  afterSeq: number,
  limit = 1000,
): Promise<Array<{ seq: number; tabId: string }>> {
  return db
    .select({ seq: changeLog.seq, tabId: changeLog.tabId })
    .from(changeLog)
    .where(gt(changeLog.seq, afterSeq))
    .orderBy(asc(changeLog.seq))
    .limit(limit);
}

export async function getFannedOutSeq(): Promise<number> {
  const [row] = await db
    .select({ v: changeLogMeta.fannedOutSeq })
    .from(changeLogMeta)
    .where(eq(changeLogMeta.id, "main"));
  return row?.v ?? 0;
}

export async function setFannedOutSeq(seq: number): Promise<void> {
  await db
    .insert(changeLogMeta)
    .values({ id: "main", fannedOutSeq: seq })
    .onConflictDoUpdate({
      target: changeLogMeta.id,
      set: { fannedOutSeq: sql`greatest(${changeLogMeta.fannedOutSeq}, ${seq})` },
    });
}

/** Seconds a change must have been committed before cursors may advance past it. */
export function changeFeedSafetySeconds(): number {
  const n = Number(process.env.CHANGE_FEED_SAFETY_SECONDS);
  return Number.isFinite(n) && n >= 0 ? n : 5;
}

/**
 * The newest position cursors may safely point at.
 *
 * Sequence numbers are handed out before commit, and `createdAt` is the
 * transaction's start time (`now()`), so a slow transaction can commit a
 * *lower* seq after a higher one is already visible. A row is therefore only
 * "settled" once it is older than the safety margin AND no other open
 * transaction started before it: the cutoff is the earlier of
 * `now() - CHANGE_FEED_SAFETY_SECONDS` and the oldest open transaction's
 * start in this database (`pg_stat_activity`). A long transaction holds the
 * cursor back instead of being skipped. The remaining overlap is delivered
 * twice, which clients tolerate because every change is idempotent.
 *
 * Needs `pg_stat_activity` to show other sessions' `xact_start` (same role, or
 * `pg_read_all_stats`); otherwise only the time margin applies. Only client
 * backends count (not autovacuum or replication), and sessions open longer
 * than an hour are ignored so a leaked connection cannot pin the cursor.
 */
export async function getSafeHeadSeq(client: DbClient = db): Promise<number> {
  const secs = changeFeedSafetySeconds();
  const cutoff = sql`least(
    now() - ${secs} * interval '1 second',
    coalesce(
      (select min(xact_start) from pg_stat_activity
        where datname = current_database()
          and backend_type = 'client backend'
          and pid <> pg_backend_pid()
          and xact_start > now() - interval '1 hour'
          and xact_start is not null),
      'infinity'::timestamptz
    )
  )`;
  const [a] = await client
    .select({ v: max(changeLog.seq) })
    .from(changeLog)
    .where(lt(changeLog.createdAt, cutoff));
  const [b] = await client
    .select({ v: max(tabTombstone.seq) })
    .from(tabTombstone)
    .where(lt(tabTombstone.createdAt, cutoff));
  return Math.max(a?.v ?? 0, b?.v ?? 0, await getPrunedThroughSeq(client));
}
