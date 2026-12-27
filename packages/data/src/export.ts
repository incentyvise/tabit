import {
  db,
  user,
  userPicture,
  account,
  session,
  userPreference,
  pushSubscription,
  aiUsageEvent,
  friendRequest,
  tab,
  tabMember,
  tabParticipant,
  tabEvent,
  expense,
  expenseSplit,
  expenseReaction,
  expenseAuditLog,
  settlement,
  settlementAuditLog,
  recurringExpenseRule,
} from "db";
import { and, asc, eq, inArray, or } from "drizzle-orm";
import { oauthApp } from "./oauth-app.js";

/**
 * Everything a user can see in Tab It, read straight from the database for the
 * "download my data" export. Shared tabs come back whole (every member's
 * expenses), the same as the app shows them. Other people are only ever
 * selected by id, name and username: never their email, sessions or devices.
 */
export type UserExportRows = NonNullable<Awaited<ReturnType<typeof loadUserExport>>>;

/** Someone other than the exporting user who appears in their data. */
export type ExportPersonRow = {
  id: string;
  name: string | null;
  username: string | null;
};

async function loadUserExport(userId: string) {
  const [profile] = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      emailVerified: user.emailVerified,
      image: user.image,
      defaultCurrency: user.defaultCurrency,
      timezone: user.timezone,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!profile) return null;

  const [
    preferences,
    signInMethods,
    sessions,
    devices,
    aiUsage,
    friendRequests,
    connectedApps,
    memberships,
    pictures,
  ] = await Promise.all([
    db
      .select({
        key: userPreference.key,
        value: userPreference.value,
        updatedAt: userPreference.updatedAt,
      })
      .from(userPreference)
      .where(eq(userPreference.userId, userId))
      .orderBy(asc(userPreference.key)),
    // Never tokens or password hashes: only which ways the user can sign in.
    db
      .select({ providerId: account.providerId, createdAt: account.createdAt })
      .from(account)
      .where(eq(account.userId, userId))
      .orderBy(asc(account.createdAt)),
    db
      .select({
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
      })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(asc(session.createdAt)),
    // Push endpoints and keys are credentials for sending to the device; leave them out.
    db
      .select({
        userAgent: pushSubscription.userAgent,
        createdAt: pushSubscription.createdAt,
      })
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, userId))
      .orderBy(asc(pushSubscription.createdAt)),
    db
      .select({
        feature: aiUsageEvent.feature,
        outcome: aiUsageEvent.outcome,
        model: aiUsageEvent.model,
        inputChars: aiUsageEvent.inputChars,
        inputTokens: aiUsageEvent.inputTokens,
        outputTokens: aiUsageEvent.outputTokens,
        latencyMs: aiUsageEvent.latencyMs,
        confidence: aiUsageEvent.confidence,
        expenseId: aiUsageEvent.expenseId,
        createdAt: aiUsageEvent.createdAt,
      })
      .from(aiUsageEvent)
      .where(eq(aiUsageEvent.userId, userId))
      .orderBy(asc(aiUsageEvent.createdAt)),
    db
      .select({
        id: friendRequest.id,
        fromUserId: friendRequest.fromUserId,
        toUserId: friendRequest.toUserId,
        status: friendRequest.status,
        createdAt: friendRequest.createdAt,
      })
      .from(friendRequest)
      .where(or(eq(friendRequest.fromUserId, userId), eq(friendRequest.toUserId, userId)))
      .orderBy(asc(friendRequest.createdAt)),
    oauthApp.listForUser(userId),
    db
      .select({ tabId: tabMember.tabId, role: tabMember.role })
      .from(tabMember)
      .where(eq(tabMember.userId, userId)),
    db
      .select({ data: userPicture.data })
      .from(userPicture)
      .where(eq(userPicture.userId, userId)),
  ]);

  const tabIds = memberships.map((m) => m.tabId);
  const tabData = tabIds.length > 0 ? await loadTabs(tabIds) : emptyTabs();

  const personIds = new Set<string>();
  for (const m of tabData.members) personIds.add(m.userId);
  for (const p of tabData.participants) if (p.userId) personIds.add(p.userId);
  for (const e of tabData.expenses) if (e.paidById) personIds.add(e.paidById);
  for (const s of tabData.splits) if (s.userId) personIds.add(s.userId);
  for (const r of tabData.reactions) personIds.add(r.userId);
  for (const s of tabData.settlements) {
    if (s.fromUserId) personIds.add(s.fromUserId);
    if (s.toUserId) personIds.add(s.toUserId);
  }
  for (const r of tabData.recurringRules) personIds.add(r.ownerUserId);
  for (const a of tabData.expenseHistory) personIds.add(a.performedById);
  for (const a of tabData.settlementHistory) personIds.add(a.performedById);
  for (const ev of tabData.events) personIds.add(ev.performedByUserId);
  for (const f of friendRequests) {
    personIds.add(f.fromUserId);
    personIds.add(f.toUserId);
  }
  personIds.delete(userId);

  const people: ExportPersonRow[] =
    personIds.size > 0
      ? await db
          .select({ id: user.id, name: user.name, username: user.username })
          .from(user)
          .where(inArray(user.id, [...personIds]))
      : [];

  return {
    profile,
    /** The profile picture, a JPEG. */
    picture: (pictures[0]?.data ?? null) as Uint8Array | null,
    preferences,
    signInMethods,
    sessions,
    devices,
    aiUsage,
    friendRequests,
    connectedApps,
    memberships,
    people,
    ...tabData,
  };
}

function emptyTabs() {
  return {
    tabs: [] as TabRows["tabs"],
    members: [] as TabRows["members"],
    participants: [] as TabRows["participants"],
    expenses: [] as TabRows["expenses"],
    splits: [] as TabRows["splits"],
    reactions: [] as TabRows["reactions"],
    settlements: [] as TabRows["settlements"],
    recurringRules: [] as TabRows["recurringRules"],
    expenseHistory: [] as TabRows["expenseHistory"],
    settlementHistory: [] as TabRows["settlementHistory"],
    events: [] as TabRows["events"],
  };
}

type TabRows = Awaited<ReturnType<typeof loadTabs>>;

async function loadTabs(tabIds: string[]) {
  const [
    tabs,
    members,
    participants,
    expenses,
    settlements,
    recurringRules,
    expenseHistory,
    settlementHistory,
    events,
  ] = await Promise.all([
    db.select().from(tab).where(inArray(tab.id, tabIds)).orderBy(asc(tab.createdAt)),
    db
      .select({ tabId: tabMember.tabId, userId: tabMember.userId, role: tabMember.role })
      .from(tabMember)
      .where(inArray(tabMember.tabId, tabIds)),
    db
      .select()
      .from(tabParticipant)
      .where(inArray(tabParticipant.tabId, tabIds))
      .orderBy(asc(tabParticipant.createdAt)),
    // Deleted expenses too: they still show in the tab's history.
    db
      .select()
      .from(expense)
      .where(inArray(expense.tabId, tabIds))
      .orderBy(asc(expense.expenseDate), asc(expense.createdAt)),
    db
      .select()
      .from(settlement)
      .where(inArray(settlement.tabId, tabIds))
      .orderBy(asc(settlement.settlementDate), asc(settlement.createdAt)),
    db
      .select()
      .from(recurringExpenseRule)
      .where(inArray(recurringExpenseRule.tabId, tabIds))
      .orderBy(asc(recurringExpenseRule.createdAt)),
    db
      .select()
      .from(expenseAuditLog)
      .where(inArray(expenseAuditLog.tabId, tabIds))
      .orderBy(asc(expenseAuditLog.performedAt)),
    db
      .select()
      .from(settlementAuditLog)
      .where(inArray(settlementAuditLog.tabId, tabIds))
      .orderBy(asc(settlementAuditLog.performedAt)),
    db
      .select()
      .from(tabEvent)
      .where(inArray(tabEvent.tabId, tabIds))
      .orderBy(asc(tabEvent.createdAt)),
  ]);

  const expenseIds = expenses.map((e) => e.id);
  const [splits, reactions] =
    expenseIds.length > 0
      ? await Promise.all([
          db.select().from(expenseSplit).where(inArray(expenseSplit.expenseId, expenseIds)),
          db
            .select()
            .from(expenseReaction)
            .where(inArray(expenseReaction.expenseId, expenseIds)),
        ])
      : [[], []];

  return {
    tabs,
    members,
    participants,
    expenses,
    splits,
    reactions,
    settlements,
    recurringRules,
    expenseHistory,
    settlementHistory,
    events,
  };
}

/** Rows for one tab, after checking the user is a member of it. */
async function loadTabExport(userId: string, tabId: string) {
  const [membership] = await db
    .select({ tabId: tabMember.tabId })
    .from(tabMember)
    .where(and(eq(tabMember.tabId, tabId), eq(tabMember.userId, userId)))
    .limit(1);
  if (!membership) return null;
  const rows = await loadTabs([tabId]);
  const ids = new Set<string>();
  for (const m of rows.members) ids.add(m.userId);
  for (const p of rows.participants) if (p.userId) ids.add(p.userId);
  for (const e of rows.expenses) if (e.paidById) ids.add(e.paidById);
  for (const s of rows.splits) if (s.userId) ids.add(s.userId);
  for (const s of rows.settlements) {
    if (s.fromUserId) ids.add(s.fromUserId);
    if (s.toUserId) ids.add(s.toUserId);
  }
  const people: ExportPersonRow[] =
    ids.size > 0
      ? await db
          .select({ id: user.id, name: user.name, username: user.username })
          .from(user)
          .where(inArray(user.id, [...ids]))
      : [];
  const [me] = await db
    .select({ timezone: user.timezone })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return { ...rows, people, timezone: me?.timezone ?? null };
}

export type TabExportRows = NonNullable<Awaited<ReturnType<typeof loadTabExport>>>;

export const userExport = {
  /** All of a user's data, or null when the user doesn't exist. */
  load: loadUserExport,
  /** One tab's ledger, or null when the user isn't a member of it. */
  loadTab: loadTabExport,
};
