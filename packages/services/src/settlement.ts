import {
  tab,
  settlement,
  user as userData,
  ensureMemberParticipantsForTab,
  getParticipantIdForTabUser,
  getParticipantById,
} from "data";
import { CURRENCY_CODES, getCurrency } from "shared";
import { log } from "otel";
import { convertToTabCurrency } from "./fx-rate.js";
import { notificationService } from "./notification.js";
import { ok, err, type Result } from "./types.js";

/**
 * Tell every tab member about a settlement change so their balances refresh
 * in realtime. Payer/payee (other than the actor) get a push; everyone else,
 * including the actor's other devices, gets a realtime-only update.
 * Failures are logged and never fail the mutation.
 */
async function notifySettlementChange(params: {
  action: "recorded" | "updated" | "deleted";
  tabId: string;
  settlementId: string;
  performedById: string;
  fromParticipantId: string | null;
  toParticipantId: string | null;
  fromUserId: string | null;
  toUserId: string | null;
  amount: number;
}): Promise<void> {
  try {
    const [members, tabInfo, actor, fromP, toP] = await Promise.all([
      tab.getMembers(params.tabId),
      tab.getTabInfoForNotifications(params.tabId, params.performedById),
      userData.getById(params.performedById),
      params.fromParticipantId ? getParticipantById(params.fromParticipantId) : null,
      params.toParticipantId ? getParticipantById(params.toParticipantId) : null,
    ]);
    if (!tabInfo || !members) return;
    const currencySymbol = getCurrency(tabInfo.currency)?.symbol ?? "$";
    const createdAt = new Date();
    await Promise.all(
      members.map((m) => {
        const involvesRecipient =
          m.userId === params.fromUserId || m.userId === params.toUserId;
        return notificationService.publishSettlementChangedToUser(
          m.userId,
          {
            action: params.action,
            tabId: params.tabId,
            settlementId: params.settlementId,
            tabName: tabInfo.name,
            isDirect: tabInfo.isDirect,
            fromUserId: params.performedById,
            fromUserName: actor?.name ?? null,
            payerName: fromP?.displayName ?? "Someone",
            payeeName: toP?.displayName ?? "someone",
            amount: params.amount.toFixed(2),
            currencySymbol,
            involvesRecipient,
            createdAt,
          },
          { push: involvesRecipient && m.userId !== params.performedById },
        );
      }),
    );
  } catch (e) {
    log("warn", `Settlement notification failed ${params.tabId}`, {
      event: "settlement.notify_failed",
      tabId: params.tabId,
      settlementId: params.settlementId,
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

export const settlementService = {
  getForTab: async (
    tabId: string,
    userId: string,
  ): Promise<Result<Awaited<ReturnType<typeof settlement.getForTab>>>> => {
    const tabData = await tab.getWithMembers(tabId);
    if (!tabData) {
      return err("Tab not found", 404);
    }
    const isMember = tabData.members.some((m) => m.userId === userId);
    if (!isMember) {
      return err("Not a member", 403);
    }
    const settlements = await settlement.getForTab(tabId);
    return ok(settlements);
  },

  getById: async (
    tabId: string,
    settlementId: string,
    userId: string,
  ): Promise<Result<Awaited<ReturnType<typeof settlement.getById>>>> => {
    const tabData = await tab.getWithMembers(tabId);
    if (!tabData) {
      return err("Tab not found", 404);
    }
    const isMember = tabData.members.some((m) => m.userId === userId);
    if (!isMember) {
      return err("Not a member", 403);
    }
    const s = await settlement.getById(settlementId);
    if (!s || s.tabId !== tabId) {
      return err("Settlement not found", 404);
    }
    return ok(s);
  },

  getAuditLog: async (
    tabId: string,
    settlementId: string,
    userId: string,
  ): Promise<Result<Awaited<ReturnType<typeof settlement.getAuditLog>>>> => {
    const tabData = await tab.getWithMembers(tabId);
    if (!tabData) {
      return err("Tab not found", 404);
    }
    const isMember = tabData.members.some((m) => m.userId === userId);
    if (!isMember) {
      return err("Not a member", 403);
    }
    const s = await settlement.getById(settlementId);
    if (!s || s.tabId !== tabId) {
      return err("Settlement not found", 404);
    }
    const auditLog = await settlement.getAuditLog(settlementId);
    return ok(auditLog);
  },

  record: async (
    tabId: string,
    fromUserId: string | null | undefined,
    toUserId: string | null | undefined,
    amount: number,
    performedById: string,
    currency?: string | null,
    originalAmount?: number | null,
    settlementDate?: Date | null,
    fromParticipantId?: string | null,
    toParticipantId?: string | null,
  ): Promise<Result<{ settlementId: string }>> => {
    const isMember = await tab.isMember(tabId, performedById);
    if (!isMember) {
      return err("Not a member", 403);
    }

    await ensureMemberParticipantsForTab(tabId);

    let fromPid =
      fromParticipantId ??
      (fromUserId ? await getParticipantIdForTabUser(tabId, fromUserId) : null);
    let toPid =
      toParticipantId ?? (toUserId ? await getParticipantIdForTabUser(tabId, toUserId) : null);
    if (!fromPid || !toPid) {
      return err("Invalid payer or payee", 400);
    }

    const fromP = await getParticipantById(fromPid);
    const toP = await getParticipantById(toPid);
    if (
      !fromP ||
      !toP ||
      fromP.tabId !== tabId ||
      toP.tabId !== tabId ||
      fromP.mergedIntoParticipantId ||
      toP.mergedIntoParticipantId
    ) {
      return err("Invalid payer or payee", 400);
    }

    const fromUserResolved = fromP.userId ?? null;
    const toUserResolved = toP.userId ?? null;

    if (fromPid === toPid) {
      return err("Payer and payee must be different people", 400);
    }

    if (fromUserResolved && !(await tab.isMember(tabId, fromUserResolved))) {
      return err("Payer must be a tab member when paying as a user", 400);
    }
    if (toUserResolved && !(await tab.isMember(tabId, toUserResolved))) {
      return err("Payee must be a tab member when receiving as a user", 400);
    }

    if (fromUserResolved != null && toUserResolved != null && fromUserResolved === toUserResolved) {
      return err("Payer and payee must be different people", 400);
    }

    const tabCurrency = (await tab.getCurrency(tabId)) ?? "USD";
    const settlementCurrency = (currency?.trim() || tabCurrency).toUpperCase();
    if (!(CURRENCY_CODES as readonly string[]).includes(settlementCurrency)) {
      return err("Invalid currency code", 400);
    }

    const enteredAmount = originalAmount ?? amount;
    const asOfDate = settlementDate ?? new Date();
    let amountTab: number;
    let storedCurrency: string | null = null;
    let storedOriginal: number | null = null;

    if (settlementCurrency === tabCurrency) {
      amountTab = enteredAmount;
    } else {
      const conv = await convertToTabCurrency({
        originalAmount: enteredAmount,
        from: settlementCurrency,
        tabCurrency,
        asOfDate,
      });
      if (!conv.success) {
        return conv;
      }
      amountTab = conv.data.amountTab;
      storedCurrency = settlementCurrency;
      storedOriginal = enteredAmount;
    }

    const settlementId = await settlement.record({
      tabId,
      fromUserId: fromUserResolved,
      toUserId: toUserResolved,
      fromParticipantId: fromPid,
      toParticipantId: toPid,
      amount: amountTab,
      currency: storedCurrency,
      originalAmount: storedOriginal,
      settlementDate: asOfDate,
      performedById,
    });
    log("info", `Settlement recorded ${tabId}`, {
      event: "settlement.recorded",
      tabId,
      fromUserId: fromUserResolved,
      toUserId: toUserResolved,
      amount: amountTab,
      currency: settlementCurrency,
      performedById,
    });
    await notifySettlementChange({
      action: "recorded",
      tabId,
      settlementId,
      performedById,
      fromParticipantId: fromPid,
      toParticipantId: toPid,
      fromUserId: fromUserResolved,
      toUserId: toUserResolved,
      amount: amountTab,
    });
    return ok({ settlementId });
  },

  update: async (
    tabId: string,
    settlementId: string,
    fromUserId: string | null | undefined,
    toUserId: string | null | undefined,
    amount: number,
    performedById: string,
    currency?: string | null,
    originalAmount?: number | null,
    settlementDate?: Date | null,
    fromParticipantId?: string | null,
    toParticipantId?: string | null,
  ): Promise<Result<void>> => {
    const existing = await settlement.getById(settlementId);
    if (!existing || existing.tabId !== tabId) {
      return err("Settlement not found", 404);
    }

    const isMember = await tab.isMember(tabId, performedById);
    if (!isMember) {
      return err("Not a member", 403);
    }

    await ensureMemberParticipantsForTab(tabId);

    let fromPid =
      fromParticipantId ??
      (fromUserId ? await getParticipantIdForTabUser(tabId, fromUserId) : null);
    let toPid =
      toParticipantId ?? (toUserId ? await getParticipantIdForTabUser(tabId, toUserId) : null);
    if (!fromPid || !toPid) {
      return err("Invalid payer or payee", 400);
    }

    const fromP = await getParticipantById(fromPid);
    const toP = await getParticipantById(toPid);
    if (
      !fromP ||
      !toP ||
      fromP.tabId !== tabId ||
      toP.tabId !== tabId ||
      fromP.mergedIntoParticipantId ||
      toP.mergedIntoParticipantId
    ) {
      return err("Invalid payer or payee", 400);
    }

    const fromUserResolved = fromP.userId ?? null;
    const toUserResolved = toP.userId ?? null;

    if (fromPid === toPid) {
      return err("Payer and payee must be different people", 400);
    }

    // Someone who left stays on the payments they were part of.
    if (
      fromUserResolved &&
      fromUserResolved !== existing.fromUserId &&
      !(await tab.isMember(tabId, fromUserResolved))
    ) {
      return err("Payer must be a tab member when paying as a user", 400);
    }
    if (
      toUserResolved &&
      toUserResolved !== existing.toUserId &&
      !(await tab.isMember(tabId, toUserResolved))
    ) {
      return err("Payee must be a tab member when receiving as a user", 400);
    }

    if (fromUserResolved != null && toUserResolved != null && fromUserResolved === toUserResolved) {
      return err("Payer and payee must be different people", 400);
    }

    const tabCurrency = (await tab.getCurrency(tabId)) ?? "USD";
    const settlementCurrency = (currency?.trim() || tabCurrency).toUpperCase();
    if (!(CURRENCY_CODES as readonly string[]).includes(settlementCurrency)) {
      return err("Invalid currency code", 400);
    }

    const enteredAmount = originalAmount ?? amount;
    const asOfDate = settlementDate ?? existing.settlementDate;
    let amountTab: number;
    let storedCurrency: string | null = null;
    let storedOriginal: number | null = null;

    if (settlementCurrency === tabCurrency) {
      amountTab = enteredAmount;
    } else {
      const conv = await convertToTabCurrency({
        originalAmount: enteredAmount,
        from: settlementCurrency,
        tabCurrency,
        asOfDate,
      });
      if (!conv.success) {
        return conv;
      }
      amountTab = conv.data.amountTab;
      storedCurrency = settlementCurrency;
      storedOriginal = enteredAmount;
    }

    await settlement.update(settlementId, tabId, {
      fromUserId: fromUserResolved,
      toUserId: toUserResolved,
      fromParticipantId: fromPid,
      toParticipantId: toPid,
      amount: amountTab,
      currency: storedCurrency,
      originalAmount: storedOriginal,
      settlementDate: asOfDate,
      performedById,
    });
    log("info", `Settlement updated ${tabId}`, {
      event: "settlement.updated",
      settlementId,
      tabId,
      fromUserId: fromUserResolved,
      toUserId: toUserResolved,
      amount: amountTab,
      currency: settlementCurrency,
      performedById,
    });
    await notifySettlementChange({
      action: "updated",
      tabId,
      settlementId,
      performedById,
      fromParticipantId: fromPid,
      toParticipantId: toPid,
      fromUserId: fromUserResolved,
      toUserId: toUserResolved,
      amount: amountTab,
    });
    return ok(undefined);
  },

  delete: async (
    tabId: string,
    settlementId: string,
    userId: string,
  ): Promise<Result<void>> => {
    const s = await settlement.getById(settlementId);
    if (!s || s.tabId !== tabId) {
      return err("Settlement not found", 404);
    }

    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }

    await settlement.delete(settlementId, tabId, userId);
    log("info", `Settlement deleted ${tabId}`, {
      event: "settlement.deleted",
      settlementId,
      tabId,
      userId,
    });
    await notifySettlementChange({
      action: "deleted",
      tabId,
      settlementId,
      performedById: userId,
      fromParticipantId: s.fromParticipantId ?? null,
      toParticipantId: s.toParticipantId ?? null,
      fromUserId: s.fromUserId,
      toUserId: s.toUserId,
      amount: Number(s.amount),
    });
    return ok(undefined);
  },
};
