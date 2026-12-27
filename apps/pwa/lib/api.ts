import { holdUpdates } from "@/lib/update-guard";
import { ORPCError } from "@orpc/client";
import type { OnboardingState } from "models";
import { trackEvent, type EventProperties } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { isNetworkError, OFFLINE_MESSAGE } from "@/lib/network-error";
import { orpcClient } from "@/src/lib/orpc-client";

/** The API's public origin: the app's own, since the API serves it. */
export function getApiUrl(): string {
  return typeof window !== "undefined" ? window.location.origin : "http://localhost:3003";
}

function errorMessage(err: unknown): string {
  if (err instanceof ORPCError) return err.message;
  if (isNetworkError(err)) return OFFLINE_MESSAGE;
  if (err instanceof Error) return err.message;
  return "Request failed";
}

/** HTTP status of a failed call; undefined for transport failures (offline, DNS, CORS, abort). */
function errorStatus(err: unknown): number | undefined {
  return err instanceof ORPCError ? err.status : undefined;
}

/** Product event for a call that succeeded. Null when nothing really happened. */
type CallEvent<T> =
  | string
  | [name: string, properties: EventProperties]
  | ((data: T) => [name: string, properties: EventProperties] | null);

function report<T>(event: CallEvent<T>, data: T): void {
  try {
    const resolved = typeof event === "function" ? event(data) : event;
    if (typeof resolved === "string") trackEvent(resolved);
    else if (resolved) trackEvent(...resolved);
  } catch {
    // analytics must never turn a saved change into an error
  }
}

async function call<T extends Record<string, unknown>>(
  fn: () => Promise<T>,
  event?: CallEvent<T>,
): Promise<
  ({ success: true } & T) | { success: false; error: string; status?: number }
> {
  try {
    const data = await fn();
    if (event) report(event, data);
    return { success: true, ...data };
  } catch (err) {
    return {
      success: false,
      error: errorMessage(err),
      status: errorStatus(err),
    };
  }
}

/**
 * What a successful mutation changed, so the query cache can be brought up to
 * date in one place (see `src/lib/cache-sync.ts`) instead of every call site
 * remembering which keys to invalidate.
 */
export type ApiChange =
  /** Expenses/settlements/members of one tab (balances, lists, summaries). */
  | { kind: "tab"; tabId: string; expenseId?: string; settlementId?: string }
  /** Only an expense's reactions. */
  | { kind: "reaction"; tabId: string; expenseId: string }
  /** The set of tabs changed (a tab was created). */
  | { kind: "tabList" }
  /** Friends, tab invites or tab membership. */
  | { kind: "membership"; tabId?: string }
  | { kind: "recurringRule"; ruleId: string; deleted?: boolean }
  | { kind: "preferences" }
  /** Name/username/currency/timezone: shown across most screens. */
  | { kind: "profile" };

type ChangeListener = (change: ApiChange) => void;
const changeListeners = new Set<ChangeListener>();

export function onApiChange(listener: ChangeListener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** `call()` for writes: on success, report what changed. */
async function mutate<T extends Record<string, unknown>>(
  fn: () => Promise<T>,
  change: ApiChange | ((data: T) => ApiChange | null),
  event?: CallEvent<T>,
): ReturnType<typeof call<T>> {
  // A reload for an app update must not cut off a save.
  const release = holdUpdates();
  const result = await call(fn, event).finally(release);
  if (result.success) {
    const c =
      typeof change === "function" ? change(result as unknown as T) : change;
    if (c) {
      for (const listener of changeListeners) {
        try {
          listener(c);
        } catch {
          // a cache listener must never break the caller
        }
      }
    }
  }
  return result;
}

const membership: ApiChange = { kind: "membership" };

function encodeBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export const api = {
  friends: {
    getPendingRequests: () =>
      call(() => orpcClient.friends.getPendingRequests()),

    // Sending a request changes nothing the sender's screens show (only
    // incoming requests are listed), so it's a plain call.
    sendRequest: (username: string) =>
      call(
        () => orpcClient.friends.sendRequest({ username }),
        "friend_request_sent",
      ),

    acceptRequest: (requestId: string) =>
      mutate(
        () => orpcClient.friends.acceptRequest({ requestId }),
        membership,
        ["friend_added", { via: "request" }],
      ),

    rejectRequest: (requestId: string) =>
      mutate(() => orpcClient.friends.rejectRequest({ requestId }), membership),

    getToken: () => call(() => orpcClient.friends.getToken()),

    resetToken: () => call(() => orpcClient.friends.resetToken()),

    previewToken: (token: string) =>
      call(() => orpcClient.friends.previewToken({ token })),

    addByToken: (token: string) =>
      mutate(
        () => orpcClient.friends.addByToken({ token }),
        membership,
        (data) =>
          data.alreadyFriends ? null : ["friend_added", { via: "link" }],
      ),

    search: (q: string, options?: { includeFriends?: boolean }) =>
      call(() =>
        orpcClient.friends.search({
          q,
          includeFriends: options?.includeFriends,
        }),
      ),

    list: () => call(() => orpcClient.friends.list()),

    getPerson: (userId: string) => call(() => orpcClient.friends.getPerson({ userId })),

    /** Someone in any of your tabs. `count`: how many quick pokes this stands for. */
    pokePerson: (userId: string, count: number) =>
      call(() => orpcClient.friends.pokePerson({ userId, count }), "friend_poked"),

    sendPaymentReminder: (friendTabId: string, tone: string, groupTabId?: string) =>
      call(
        () =>
          orpcClient.friends.sendPaymentReminder({
            friendTabId,
            groupTabId,
            tone: tone as Parameters<
              typeof orpcClient.friends.sendPaymentReminder
            >[0]["tone"],
          }),
        ["payment_reminder_sent", { tone }],
      ),
  },

  tabInvites: {
    getByToken: (token: string) =>
      call(() => orpcClient.tabInvites.getByToken({ token })),

    joinByToken: (token: string) =>
      mutate(
        () => orpcClient.tabInvites.joinByToken({ token }),
        membership,
        (data) => (data.alreadyMember ? null : ["tab_joined", { via: "link" }]),
      ),

    getToken: (tabId: string) =>
      call(() => orpcClient.tabInvites.getToken({ tabId })),

    resetToken: (tabId: string) =>
      call(() => orpcClient.tabInvites.resetToken({ tabId })),

    getPendingRequests: () =>
      call(() => orpcClient.tabInvites.getPendingRequests()),

    sendRequest: (tabId: string, username: string) =>
      call(
        () => orpcClient.tabInvites.sendRequest({ tabId, username }),
        "tab_invite_sent",
      ),

    acceptRequest: (requestId: string) =>
      mutate(
        () => orpcClient.tabInvites.acceptRequest({ requestId }),
        membership,
        ["tab_joined", { via: "request" }],
      ),

    rejectRequest: (requestId: string) =>
      mutate(
        () => orpcClient.tabInvites.rejectRequest({ requestId }),
        membership,
      ),
  },

  tabs: {
    list: () => call(() => orpcClient.tabs.list()),

    get: (tabId: string) => call(() => orpcClient.tabs.get({ tabId })),

    getBalances: (tabId: string) =>
      call(() => orpcClient.tabs.getBalances({ tabId })),

    getSharedGroupTabs: (tabId: string) =>
      call(() => orpcClient.tabs.getSharedGroupTabs({ tabId })),

    create: (name: string, currency?: string) =>
      mutate(
        () =>
          orpcClient.tabs.create(
            currency !== undefined ? { name, currency } : { name },
          ),
        { kind: "tabList" },
        ["tab_created", currency ? { currency } : {}],
      ),

    update: (tabId: string, updates: { name?: string; currency?: string }) =>
      mutate(() => orpcClient.tabs.update({ tabId, updates }), {
        kind: "tab",
        tabId,
      }),

    setArchived: (tabId: string, archived: boolean) =>
      mutate(
        () => orpcClient.tabs.setArchived({ tabId, archived }),
        { kind: "tab", tabId },
        archived ? "tab_archived" : "tab_unarchived",
      ),

    addMember: (tabId: string, email: string, role?: string) =>
      mutate(
        () =>
          orpcClient.tabs.addMember({
            tabId,
            body: {
              email,
              role: (role ?? "member") as "owner" | "member",
            },
          }),
        { kind: "membership", tabId },
      ),

    removeMember: (tabId: string, userId: string) =>
      mutate(() => orpcClient.tabs.removeMember({ tabId, userId }), {
        kind: "membership",
        tabId,
      }),

    createPlaceholder: (tabId: string, displayName: string) =>
      mutate(
        () =>
          orpcClient.tabs.createPlaceholder({
            tabId,
            body: { displayName },
          }),
        { kind: "tab", tabId },
        "placeholder_added",
      ),

    renamePlaceholder: (
      tabId: string,
      participantId: string,
      displayName: string,
    ) =>
      mutate(
        () =>
          orpcClient.tabs.renamePlaceholder({
            tabId,
            participantId,
            body: { displayName },
          }),
        { kind: "tab", tabId },
      ),

    mergePlaceholder: (
      tabId: string,
      participantId: string,
      targetUserId: string,
    ) =>
      mutate(
        () =>
          orpcClient.tabs.mergePlaceholder({
            tabId,
            participantId,
            body: { targetUserId },
          }),
        { kind: "membership", tabId },
        "placeholder_merged",
      ),

    listRecurringExpenses: (tabId: string) =>
      call(() => orpcClient.recurringExpenses.listForTab({ tabId })),

    createRecurringExpense: (tabId: string, body: Record<string, unknown>) =>
      mutate(() => orpcClient.recurringExpenses.createForTab({ tabId, body }), {
        kind: "tab",
        tabId,
      }),
  },

  recurringExpenses: {
    get: (ruleId: string) =>
      call(() => orpcClient.recurringExpenses.get({ ruleId })),

    update: (ruleId: string, body: Record<string, unknown>) =>
      mutate(
        () => orpcClient.recurringExpenses.update({ ruleId, body }),
        {
          kind: "recurringRule",
          ruleId,
        },
        "recurring_expense_updated",
      ),

    delete: (ruleId: string) =>
      mutate(
        () => orpcClient.recurringExpenses.delete({ ruleId }),
        {
          kind: "recurringRule",
          ruleId,
          deleted: true,
        },
        "recurring_expense_deleted",
      ),
  },

  expenses: {
    list: (
      tabId: string,
      options?: {
        limit?: number;
        offset?: number;
        filter?: "all" | "involved" | "owed" | "owe";
        search?: string;
      },
    ) => call(() => orpcClient.expenses.list({ tabId, ...options })),

    get: (tabId: string, expenseId: string) =>
      call(() => orpcClient.expenses.get({ tabId, expenseId })),

    getAuditLog: (tabId: string, expenseId: string) =>
      call(() => orpcClient.expenses.getAuditLog({ tabId, expenseId })),

    fxPreview: (
      tabId: string,
      params: { amount: number; currency: string; expenseDate?: string },
    ) => call(() => orpcClient.expenses.fxPreview({ tabId, ...params })),

    create: (
      tabId: string,
      body: {
        amount: number;
        currency?: string;
        description: string;
        paidById?: string;
        paidByParticipantId?: string;
        splitType?: string;
        participantIds?: string[];
        splits?: { userId: string; amount?: number; weight?: number }[];
        expenseDate?: string | Date;
        createRecurringRule?: Record<string, unknown>;
      },
    ) =>
      mutate(() => orpcClient.expenses.create({ tabId, body }), {
        kind: "tab",
        tabId,
      }),

    createBulk: (
      tabId: string,
      expenses: Array<{
        amount: number;
        currency?: string;
        description: string;
        paidById?: string;
        paidByParticipantId?: string;
        splitType: "equal" | "custom" | "percent" | "shares";
        /** `userId` is a participant id for placeholders. */
        splits: { userId: string; amount?: number; weight?: number }[];
        /** Split amounts are in `currency`, not the tab's currency. */
        splitsInExpenseCurrency?: boolean;
        expenseDate: string;
        participantIds?: string[];
      }>,
    ) =>
      mutate(
        () => orpcClient.expenses.createBulk({ tabId, expenses }),
        {
          kind: "tab",
          tabId,
        },
        (data) => [
          "expenses_imported",
          { imported: data.imported ?? 0, failed: data.failed ?? 0 },
        ],
      ),

    update: (
      tabId: string,
      expenseId: string,
      body: {
        amount?: number;
        currency?: string;
        description?: string;
        paidById?: string;
        paidByParticipantId?: string;
        splitType?: string;
        expenseDate?: string;
        participantIds?: string[];
        splits?: { userId: string; amount?: number; weight?: number }[];
      },
    ) =>
      mutate(
        () => orpcClient.expenses.update({ tabId, expenseId, body }),
        {
          kind: "tab",
          tabId,
          expenseId,
        },
        "expense_edited",
      ),

    delete: (tabId: string, expenseId: string) =>
      mutate(
        () => orpcClient.expenses.delete({ tabId, expenseId }),
        {
          kind: "tab",
          tabId,
          expenseId,
        },
        "expense_deleted",
      ),

    restore: (tabId: string, expenseId: string) =>
      mutate(
        () => orpcClient.expenses.restore({ tabId, expenseId }),
        {
          kind: "tab",
          tabId,
          expenseId,
        },
        "expense_restored",
      ),

    addReaction: (tabId: string, expenseId: string, emoji: string) =>
      mutate(
        () => orpcClient.expenses.addReaction({ tabId, expenseId, emoji }),
        { kind: "reaction", tabId, expenseId },
        "expense_reaction_added",
      ),

    removeReaction: (tabId: string, expenseId: string) =>
      mutate(() => orpcClient.expenses.removeReaction({ tabId, expenseId }), {
        kind: "reaction",
        tabId,
        expenseId,
      }),
  },

  settlements: {
    list: (tabId: string) =>
      call(() => orpcClient.tabs.listSettlements({ tabId })),

    get: (tabId: string, settlementId: string) =>
      call(() => orpcClient.tabs.getSettlement({ tabId, settlementId })),

    record: (
      tabId: string,
      body: {
        fromUserId: string | null;
        toUserId: string | null;
        fromParticipantId: string;
        toParticipantId: string;
        amount: number;
        currency?: string;
        originalAmount?: number;
        settlementDate?: string;
      },
    ) =>
      mutate(
        () =>
          orpcClient.tabs.recordSettlement({
            tabId,
            body: { tabId, ...body } as Parameters<
              typeof orpcClient.tabs.recordSettlement
            >[0]["body"],
          }),
        { kind: "tab", tabId },
        "settlement_recorded",
      ),

    update: (
      tabId: string,
      settlementId: string,
      body: {
        fromUserId: string | null;
        toUserId: string | null;
        fromParticipantId: string;
        toParticipantId: string;
        amount: number;
        currency?: string;
        originalAmount?: number;
        settlementDate?: string;
      },
    ) =>
      mutate(
        () =>
          orpcClient.tabs.updateSettlement({
            tabId,
            settlementId,
            body: body as Parameters<
              typeof orpcClient.tabs.updateSettlement
            >[0]["body"],
          }),
        { kind: "tab", tabId, settlementId },
        "settlement_edited",
      ),

    delete: (tabId: string, settlementId: string) =>
      mutate(
        () => orpcClient.tabs.deleteSettlement({ tabId, settlementId }),
        { kind: "tab", tabId, settlementId },
        "settlement_deleted",
      ),

    getAuditLog: (tabId: string, settlementId: string) =>
      call(() =>
        orpcClient.tabs.getSettlementAuditLog({ tabId, settlementId }),
      ),
  },

  fx: {
    /** Today's rates to one currency; ones without a rate are left out. */
    rates: (to: string, from: string[]) =>
      call(() => orpcClient.fx.rates({ to, from })),
  },

  activity: {
    list: (options?: { limit?: number; offset?: number }) =>
      call(() => orpcClient.activity.list(options ?? {})),
  },

  search: {
    entries: (query: string, page: { limit: number; offset: number }) =>
      call(() => orpcClient.search.entries({ query, ...page })),

    directory: (query: string) => call(() => orpcClient.search.directory({ query })),
  },

  profile: {
    update: (data: {
      name?: string;
      defaultCurrency?: string | null;
      timezone?: string | null;
    }) => mutate(() => orpcClient.profile.update(data), { kind: "profile" }),

    pictures: (userIds: string[]) => call(() => orpcClient.profile.pictures({ userIds })),

    // The picture's own query is updated by lib/use-picture.ts; nothing else shows it.
    setPicture: (picture: Blob) =>
      mutate(() => orpcClient.profile.setPicture({ picture }), () => null),

    removePicture: () => mutate(() => orpcClient.profile.removePicture(), () => null),
  },

  preferences: {
    get: () => call(() => orpcClient.preferences.get()),

    update: (data: {
      addExpensePreference?: "ai" | "manual";
      timezone?: string | null;
      onboarding?: OnboardingState;
      changelogSeen?: string;
      changelogPush?: boolean;
    }) =>
      mutate(() => orpcClient.preferences.update(data), {
        kind: "preferences",
      }),
  },

  username: {
    check: async (username: string) => {
      const result = await call(() => orpcClient.username.check({ username }));
      if (!result.success) {
        return { available: null as boolean | null, error: result.error };
      }
      return { available: result.available as boolean, error: undefined };
    },

    update: (username: string) =>
      mutate(() => orpcClient.username.update({ username }), {
        kind: "profile",
      }),
  },

  push: {
    subscribe: (subscription: PushSubscriptionJSON) =>
      call(() =>
        orpcClient.push.subscribe({
          endpoint: subscription.endpoint!,
          keys: {
            p256dh: subscription.keys!.p256dh,
            auth: subscription.keys!.auth,
          },
        }),
      ),

    unsubscribe: (endpoint: string) =>
      call(() => orpcClient.push.unsubscribe({ endpoint })),

    test: () => call(() => orpcClient.push.test()),

    testTabInvite: () => call(() => orpcClient.push.testTabInvite()),
  },

  notifications: {
    getToken: async (): Promise<{ token: string }> => {
      try {
        const session = await authClient.getSession();
        const userId = session.data?.user?.id;
        if (!userId) throw new Error("Unauthorized");
        return { token: encodeBase64Url(`${userId}:${Date.now()}`) };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err),
        } as unknown as { token: string };
      }
    },

    getMissed: (since: number) =>
      call(() => orpcClient.notifications.listMissed({ since })),
  },

  ai: {
    /** Reads expenses out of text for the user to check. Saves nothing. */
    draftExpense: (body: Parameters<typeof orpcClient.ai.draftExpense>[0]) =>
      call(
        async () => ({ result: await orpcClient.ai.draftExpense(body) }),
        ({ result }) =>
          result.kind === "draft"
            ? ["ai_expense_drafted", { drafts: result.drafts.length }]
            : ["ai_expense_question", {}],
      ),
  },
};
