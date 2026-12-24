import {
  expense,
  recurringExpense,
  tab,
  user as userData,
  ensureMemberParticipantsForTab,
  getParticipantIdForTabUser,
} from "data";
import type { GetExpensesForTabOptions } from "data";
import {
  createExpenseSchema,
  createRecurringExpenseRuleSchema,
  recurringExpenseTemplateSchema,
  recurringScheduleSchema,
  type CreateRecurringExpenseRuleInput,
} from "models";
import { CURRENCY_CODES, getCurrency } from "shared";
import { log, spanEvent } from "otel";
import { DateTime } from "luxon";
import { ok, err, type Result } from "./types.js";
import { notificationService } from "./notification.js";
import { convertToTabCurrency } from "./fx-rate.js";
import {
  dateKeyCompare,
  nextScheduleKeyAfter,
  resolveIanaZone,
} from "./recurring-schedule.js";

function roundTo2(n: number): number {
  return Math.round(n * 100) / 100;
}

type LedgerMember = {
  /** Null for placeholder participants. */
  userId: string | null;
  participantId: string;
};

function displayNameOf(
  u: { name: string | null; username?: string | null } | null | undefined,
): string | null {
  return u?.name ?? (u?.username ? `@${u.username}` : null);
}

/**
 * Everyone with an account whose balance an expense touches: people in the
 * split plus the payer, keyed by userId (placeholders have no account).
 */
function involvedUsers(
  members: LedgerMember[],
  payer: { userId: string | null; participantId: string },
): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of members) if (m.userId) out.set(m.userId, m.participantId);
  if (payer.userId) out.set(payer.userId, payer.participantId);
  return out;
}

/**
 * "Expense added" to everyone involved except the person who added it. The
 * sender is always that person; when someone else paid, `payerName` says who,
 * and the payer is told what they're owed rather than what they owe.
 */
async function notifyExpenseAdded(params: {
  tabId: string;
  expenseId: string;
  tabInfo: { name: string; isDirect: boolean };
  performedById: string;
  actorName: string | null;
  payer: { userId: string | null; participantId: string; name: string | null };
  members: LedgerMember[];
  splitByParticipant: Map<string, number>;
  amountTab: number;
  description: string;
  notifyAmount: string;
  currencySymbol: string;
  recurring?: {
    recurringRuleId: string;
    recurringRuleTitle: string;
    ruleOwnerName: string | null;
    editRulePath: string;
  };
}): Promise<number> {
  const recipients = involvedUsers(params.members, params.payer);
  recipients.delete(params.performedById);
  const payerIsActor = params.payer.userId === params.performedById;
  const createdAt = new Date();
  for (const [userId, participantId] of recipients) {
    const isPayer = participantId === params.payer.participantId;
    const share = params.splitByParticipant.get(participantId);
    await notificationService.publishExpenseAddedToUser(userId, {
      tabId: params.tabId,
      expenseId: params.expenseId,
      tabName: params.tabInfo.name,
      isDirect: params.tabInfo.isDirect,
      fromUserId: params.performedById,
      fromUserName: params.actorName,
      payerName: payerIsActor ? undefined : (params.payer.name ?? "Someone"),
      description: params.description,
      amount: params.notifyAmount,
      recipientOweAmount: isPayer ? undefined : share?.toString(),
      recipientIsPayer: isPayer || undefined,
      recipientOwedAmount: isPayer
        ? roundTo2(params.amountTab - (share ?? 0)).toString()
        : undefined,
      currencySymbol: params.currencySymbol,
      createdAt,
      ...params.recurring,
    });
  }
  return recipients.size;
}

type ResolvedSplitRow = {
  userId: string | null;
  participantId: string;
  amount: number;
  /** Stored for percent/shares; null for equal/custom. */
  weight: number | null;
};

function splitSummary(splits: ResolvedSplitRow[]) {
  return {
    splitCount: splits.length,
    participantCount: splits.length,
  };
}

function formatExpenseLogDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function resolveLedgerMembers(
  tabParticipants: Array<{ id: string; userId: string | null }>,
  orderedKeys: string[],
): LedgerMember[] {
  const out: LedgerMember[] = [];
  for (const key of orderedKeys) {
    const byId = tabParticipants.find((p) => p.id === key);
    if (byId) {
      out.push({ userId: byId.userId, participantId: byId.id });
      continue;
    }
    const byUser = tabParticipants.find((p) => p.userId === key);
    if (byUser) {
      out.push({ userId: byUser.userId, participantId: byUser.id });
    }
  }
  return out;
}

/**
 * Split lines keyed by participant id. A line's `userId` holds either a user id
 * or a participant id: placeholders have no account, so only the latter.
 */
function buildSplitInputMap(
  members: LedgerMember[],
  inputSplits: Array<{ userId: string; amount?: number; weight?: number }> | undefined,
): Map<string, { amount?: number; weight?: number }> | null {
  if (!inputSplits || inputSplits.length !== members.length) return null;
  const map = new Map<string, { amount?: number; weight?: number }>();
  for (const line of inputSplits) {
    const member = members.find(
      (m) => m.participantId === line.userId || m.userId === line.userId,
    );
    if (!member || map.has(member.participantId)) return null;
    map.set(member.participantId, line);
  }
  return map;
}

/**
 * Restate custom amounts entered in the expense's currency as tab-currency
 * amounts that add up to `amountTab`. Rounding goes to the largest share, and
 * a share too small to convert becomes 0.01 rather than nothing.
 */
function convertCustomSplits<T extends { amount?: number }>(
  lines: T[],
  originalAmount: number,
  amountTab: number,
): T[] {
  const converted = lines.map((l) => ({
    ...l,
    amount:
      (l.amount ?? 0) > 0
        ? Math.max(0.01, roundTo2((l.amount! * amountTab) / originalAmount))
        : 0,
  }));
  const largest = converted.reduce((a, b) => (b.amount > a.amount ? b : a));
  const sum = converted.reduce((acc, l) => acc + l.amount, 0);
  largest.amount = roundTo2(largest.amount + amountTab - sum);
  return converted;
}

function calculateSplits(
  amountTab: number,
  members: LedgerMember[],
  splitType: string,
  inputSplits?: Array<{ userId: string; amount?: number; weight?: number }>,
): { splits: ResolvedSplitRow[] } | { error: string } {
  if (members.length < 1) return { error: "Invalid split" };

  if (splitType === "equal") {
    if (members.length === 1) {
      return {
        splits: [
          {
            userId: members[0]!.userId,
            participantId: members[0]!.participantId,
            amount: roundTo2(amountTab),
            weight: null,
          },
        ],
      };
    }
    const perPerson = Math.floor((amountTab / members.length) * 100) / 100;
    const remainder = roundTo2(amountTab - perPerson * (members.length - 1));
    return {
      splits: members.map((m, i) => ({
        userId: m.userId,
        participantId: m.participantId,
        amount: i === members.length - 1 ? remainder : perPerson,
        weight: null,
      })),
    };
  }

  const splitMap = buildSplitInputMap(members, inputSplits);
  if (!splitMap) {
    return {
      error:
        splitType === "custom"
          ? "Custom split requires one entry per participant with amounts"
          : splitType === "percent"
            ? "Percent split requires one entry per participant with weights"
            : splitType === "shares"
              ? "Shares split requires one entry per participant with weights"
              : "Invalid split",
    };
  }

  if (splitType === "custom") {
    let sum = 0;
    const rows: ResolvedSplitRow[] = [];
    for (const m of members) {
      const line = splitMap.get(m.participantId)!;
      if (line.amount === undefined) {
        return { error: "Custom split requires an amount for each participant" };
      }
      if (line.amount <= 0) {
        return { error: "Each participant must have a positive split amount" };
      }
      sum += line.amount;
      rows.push({
        userId: m.userId,
        participantId: m.participantId,
        amount: roundTo2(line.amount),
        weight: null,
      });
    }
    if (Math.abs(roundTo2(sum) - roundTo2(amountTab)) > 0.01) {
      return { error: "Custom split amounts must sum to the expense total" };
    }
    return { splits: rows };
  }

  if (splitType === "percent") {
    let weightSum = 0;
    const weights: number[] = [];
    for (const m of members) {
      const w = splitMap.get(m.participantId)!.weight;
      if (w === undefined) {
        return { error: "Percent split requires a weight for each participant" };
      }
      weightSum += w;
      weights.push(w);
    }
    if (Math.abs(weightSum - 100) > 0.01) {
      return { error: "Percentages must sum to 100" };
    }

    if (members.length === 1) {
      return {
        splits: [
          {
            userId: members[0]!.userId,
            participantId: members[0]!.participantId,
            amount: roundTo2(amountTab),
            weight: weights[0]!,
          },
        ],
      };
    }

    const amounts: number[] = [];
    for (let i = 0; i < members.length - 1; i++) {
      amounts.push(roundTo2((weights[i]! / 100) * amountTab));
    }
    const allocated = amounts.reduce((a, b) => a + b, 0);
    amounts.push(roundTo2(amountTab - allocated));

    return {
      splits: members.map((m, i) => ({
        userId: m.userId,
        participantId: m.participantId,
        amount: amounts[i]!,
        weight: weights[i]!,
      })),
    };
  }

  if (splitType === "shares") {
    let totalShares = 0;
    const weights: number[] = [];
    for (const m of members) {
      const w = splitMap.get(m.participantId)!.weight;
      if (w === undefined) {
        return { error: "Shares split requires a weight for each participant" };
      }
      if (!Number.isInteger(w) || w < 1) {
        return { error: "Share counts must be positive integers" };
      }
      totalShares += w;
      weights.push(w);
    }

    if (members.length === 1) {
      return {
        splits: [
          {
            userId: members[0]!.userId,
            participantId: members[0]!.participantId,
            amount: roundTo2(amountTab),
            weight: weights[0]!,
          },
        ],
      };
    }

    const amounts: number[] = [];
    for (let i = 0; i < members.length - 1; i++) {
      amounts.push(roundTo2((weights[i]! / totalShares) * amountTab));
    }
    const allocated = amounts.reduce((a, b) => a + b, 0);
    amounts.push(roundTo2(amountTab - allocated));

    return {
      splits: members.map((m, i) => ({
        userId: m.userId,
        participantId: m.participantId,
        amount: amounts[i]!,
        weight: weights[i]!,
      })),
    };
  }

  return { error: "Invalid split" };
}

export type CreateExpenseInput = {
  tabId: string;
  paidById?: string;
  paidByParticipantId?: string;
  /** Amount in `currency` (defaults to tab currency). */
  amount: number;
  currency?: string;
  description: string;
  splitType: "equal" | "custom" | "percent" | "shares";
  expenseDate: Date;
  participantIds?: string[];
  splits?: Array<{ userId: string; amount?: number; weight?: number }>;
  /** When set, rule + occurrence + expense link are created in one DB transaction after the expense row is validated. */
  createRecurringRule?: CreateRecurringExpenseRuleInput;
};

export type CreateExpenseSuccess = {
  expenseId: string;
  tabId: string;
  /** Tab-currency total (splits). */
  amount: number;
  description: string;
  tabName: string;
  /** Tab ISO code (format split amounts). */
  currency: string;
  expenseCurrency: string;
  originalAmount: number;
  fxRateDate?: string;
  participants: Array<{
    userId: string;
    name: string | null;
    paid?: number;
    owes?: number;
  }>;
};

/**
 * Cache the exchange rates a bulk import needs a few at a time, so a long trip
 * abroad doesn't fetch one day after another. Failures surface per row later.
 */
async function warmFxRates(
  rows: Array<Record<string, unknown>>,
  tabCurrency: string,
): Promise<void> {
  const needed = new Map<string, { from: string; asOfDate: Date }>();
  for (const row of rows) {
    const from =
      typeof row.currency === "string" ? row.currency.trim().toUpperCase() : "";
    if (!from || from === tabCurrency) continue;
    if (!(CURRENCY_CODES as readonly string[]).includes(from)) continue;
    const asOfDate = new Date(row.expenseDate as string | Date);
    if (Number.isNaN(asOfDate.getTime())) continue;
    needed.set(`${from}|${asOfDate.toISOString().slice(0, 10)}`, { from, asOfDate });
  }
  const pending = [...needed.values()];
  const CONCURRENCY = 8;
  for (let i = 0; i < pending.length; i += CONCURRENCY) {
    await Promise.all(
      pending
        .slice(i, i + CONCURRENCY)
        .map((p) => convertToTabCurrency({ ...p, originalAmount: 1, tabCurrency })),
    );
  }
}

export const expenseService = {
  getForTab: async (
    tabId: string,
    userId: string,
    options?: GetExpensesForTabOptions,
  ): Promise<Result<{ expenses: Awaited<ReturnType<typeof expense.getForTab>>["expenses"]; total: number }>> => {
    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }
    const result = await expense.getForTab(tabId, options);
    return ok({ expenses: result.expenses, total: result.total });
  },

  getById: async (
    tabId: string,
    expenseId: string,
    userId: string,
  ): Promise<Result<Awaited<ReturnType<typeof expense.getById>>>> => {
    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }
    const exp = await expense.getById(expenseId);
    if (!exp || exp.tabId !== tabId) {
      return err("Expense not found", 404);
    }
    return ok(exp);
  },

  getAuditLog: async (
    tabId: string,
    expenseId: string,
    userId: string,
  ): Promise<Result<Awaited<ReturnType<typeof expense.getAuditLog>>>> => {
    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }
    const exp = await expense.getById(expenseId);
    if (!exp || exp.tabId !== tabId) {
      return err("Expense not found", 404);
    }
    const auditLog = await expense.getAuditLog(expenseId);
    return ok(auditLog);
  },

  create: async (
    input: CreateExpenseInput,
    performedById: string,
  ): Promise<Result<CreateExpenseSuccess>> => {
    const serviceStartMs = Date.now();
    spanEvent("expense.create.start", {
      tabId: input.tabId,
      performedById,
      hasRecurringRule: input.createRecurringRule != null,
    });

    const isMember = await tab.isMember(input.tabId, performedById);
    if (!isMember) {
      return err("Not a member of this tab", 403);
    }

    const tabDetail = await tab.getWithMembers(input.tabId);
    if (!tabDetail) {
      return err("Tab not found", 404);
    }
    await ensureMemberParticipantsForTab(input.tabId);
    spanEvent("expense.create.tab_context_loaded", {
      tabCurrency: tabDetail.currency,
      memberCount: tabDetail.members.length,
      durationMs: Date.now() - serviceStartMs,
    });

    const paidByParticipantId =
      input.paidByParticipantId ??
      (input.paidById
        ? await getParticipantIdForTabUser(input.tabId, input.paidById)
        : null);
    if (!paidByParticipantId) {
      return err("Invalid payer", 400);
    }
    const payerParticipant = tabDetail.participants.find((p) => p.id === paidByParticipantId);
    if (!payerParticipant) {
      return err("Invalid payer", 400);
    }
    const paidByUserId = payerParticipant.userId;
    const payerOk =
      payerParticipant.kind === "placeholder" ||
      (!!paidByUserId && (await tab.isMember(input.tabId, paidByUserId)));
    if (!payerOk) {
      return err("Payer must be a tab participant", 400);
    }

    const participantKeyOrder =
      input.participantIds && input.participantIds.length > 0
        ? input.participantIds
        : tabDetail.participants.map((p) => p.id);

    const members = resolveLedgerMembers(tabDetail.participants, participantKeyOrder);

    if (members.length < 1) {
      return err("At least one person must be in the split", 400);
    }
    if (members.length === 1 && members[0]!.participantId === paidByParticipantId) {
      return err("Payer cannot be the only member of the split", 400);
    }

    const tabCurrency = (await tab.getCurrency(input.tabId)) ?? "USD";
    const expenseCurrency = (input.currency?.trim() || tabCurrency).toUpperCase();
    if (!(CURRENCY_CODES as readonly string[]).includes(expenseCurrency)) {
      return err("Invalid currency code", 400);
    }

    const conv = await convertToTabCurrency({
      originalAmount: input.amount,
      from: expenseCurrency,
      tabCurrency,
      asOfDate: input.expenseDate,
    });
    if (!conv.success) {
      return conv;
    }
    const amountTab = conv.data.amountTab;

    const splitResult = calculateSplits(amountTab, members, input.splitType, input.splits);
    if ("error" in splitResult) {
      return err(splitResult.error, 400);
    }
    const splits = splitResult.splits;
    spanEvent("expense.create.split_calculated", {
      tabId: input.tabId,
      amount: amountTab,
      splitCount: splits.length,
      durationMs: Date.now() - serviceStartMs,
    });

    const expensePayload = {
      tabId: input.tabId,
      paidById: paidByUserId,
      paidByParticipantId,
      amount: amountTab,
      currency: expenseCurrency,
      originalAmount: input.amount,
      description: input.description,
      splitType: input.splitType,
      expenseDate: input.expenseDate,
      splits: splits.map((s) => ({
        participantId: s.participantId,
        userId: s.userId,
        amount: s.amount,
        weight: s.weight ?? undefined,
      })),
      performedById,
    };

    let expenseId: string;
    const persistStartMs = Date.now();
    spanEvent("expense.create.persist_start", {
      tabId: input.tabId,
      splitCount: splits.length,
    });
    if (input.createRecurringRule) {
      const crParsed = createRecurringExpenseRuleSchema.safeParse(input.createRecurringRule);
      if (!crParsed.success) {
        return err(crParsed.error.flatten().formErrors[0] ?? "Invalid recurring rule", 400);
      }
      const cr = crParsed.data;
      const owner = await userData.getById(performedById);
      const zone = resolveIanaZone(owner?.timezone);
      const schedule = recurringScheduleSchema.parse(cr.schedule);
      const template = recurringExpenseTemplateSchema.parse(cr.template);
      const expenseDateKey = DateTime.fromJSDate(input.expenseDate, { zone }).toFormat(
        "yyyy-LL-dd",
      );
      if (dateKeyCompare(expenseDateKey, cr.startsOn) < 0) {
        return err("Expense date must be on or after the recurring rule start date", 400);
      }
      const nextDueKey = nextScheduleKeyAfter(
        schedule,
        expenseDateKey,
        zone,
        cr.endsOn ?? null,
      );
      const linked = await recurringExpense.insertRuleAndExpenseInTransaction(
        {
          tabId: input.tabId,
          ownerUserId: performedById,
          status: "active",
          schedule,
          template,
          startsOn: cr.startsOn,
          endsOn: cr.endsOn ?? null,
          maxCount: cr.maxCount ?? null,
          postedCount: 1,
          nextDueKey,
        },
        expensePayload,
        expenseDateKey,
      );
      expenseId = linked.expenseId;
      log("info", `Expense created ${expenseId}`, {
        event: "expense.created",
        expenseId,
        tabId: input.tabId,
        performedById,
        paidByUserId,
        paidByParticipantId,
        amount: amountTab,
        originalAmount: input.amount,
        tabCurrency,
        currency: expenseCurrency,
        splitType: input.splitType,
        expenseDate: formatExpenseLogDate(input.expenseDate),
        descriptionLength: input.description.length,
        hasRecurringRule: true,
        recurringRuleId: linked.ruleId,
        ...splitSummary(splits),
        durationMs: Date.now() - serviceStartMs,
      });
    } else {
      expenseId = await expense.create(expensePayload);
      log("info", `Expense created ${expenseId}`, {
        event: "expense.created",
        expenseId,
        tabId: input.tabId,
        performedById,
        paidByUserId,
        paidByParticipantId,
        amount: amountTab,
        originalAmount: input.amount,
        tabCurrency,
        currency: expenseCurrency,
        splitType: input.splitType,
        expenseDate: formatExpenseLogDate(input.expenseDate),
        descriptionLength: input.description.length,
        hasRecurringRule: false,
        ...splitSummary(splits),
        durationMs: Date.now() - serviceStartMs,
      });
    }
    spanEvent("expense.create.persist_complete", {
      expenseId,
      persistDurationMs: Date.now() - persistStartMs,
    });

    const tabInfo = await tab.getTabInfoForNotifications(input.tabId, performedById);
    const payerUser = paidByUserId ? await userData.getById(paidByUserId) : null;
    const payerDisplayName = displayNameOf(payerUser) ?? payerParticipant.displayName;
    const actorUser =
      paidByUserId === performedById ? payerUser : await userData.getById(performedById);
    const splitByParticipant = new Map(splits.map((s) => [s.participantId, s.amount]));
    const participants = members.map((m) => {
      const meta = tabDetail.participants.find((p) => p.id === m.participantId);
      const name =
        meta?.user?.name ??
        meta?.displayName ??
        (meta?.user?.username ? `@${meta.user.username}` : null);
      const share = splitByParticipant.get(m.participantId) ?? 0;
      const isPayer = m.participantId === paidByParticipantId;
      return {
        userId: m.userId ?? m.participantId,
        name,
        paid: isPayer ? amountTab : undefined,
        owes: !isPayer ? share : undefined,
      };
    });

    const notifyAmount =
      expenseCurrency !== tabCurrency
        ? `${input.amount} ${expenseCurrency} (${amountTab} ${tabCurrency})`
        : String(amountTab);
    const currencySymbol = getCurrency(tabCurrency)?.symbol ?? "$";

    const notificationStartMs = Date.now();
    spanEvent("expense.create.notifications_start", { expenseId });

    const recipientCount = tabInfo
      ? await notifyExpenseAdded({
          tabId: input.tabId,
          expenseId,
          tabInfo,
          performedById,
          actorName:
            displayNameOf(actorUser) ??
            tabDetail.participants.find((p) => p.userId === performedById)?.displayName ??
            null,
          payer: {
            userId: paidByUserId,
            participantId: paidByParticipantId,
            name: payerDisplayName,
          },
          members,
          splitByParticipant,
          amountTab,
          description: input.description,
          notifyAmount,
          currencySymbol,
        })
      : 0;
    spanEvent("expense.create.notifications_complete", {
      expenseId,
      recipientCount,
      notificationDurationMs: Date.now() - notificationStartMs,
    });

    return ok({
      expenseId,
      tabId: input.tabId,
      amount: amountTab,
      description: input.description,
      tabName: tabInfo?.displayName ?? "Tab",
      currency: tabCurrency,
      expenseCurrency,
      originalAmount: input.amount,
      fxRateDate:
        expenseCurrency !== tabCurrency ? conv.data.rateDate : undefined,
      participants,
    });
  },

  /**
   * Create an expense from a recurring rule (idempotent per ruleId + occurrenceKey).
   * `performedById` for audit/notifications is always `ruleOwnerId`.
   */
  postRecurringOccurrence: async (
    ruleId: string,
    occurrenceKey: string,
    ruleTitle: string,
    ruleOwnerId: string,
    input: CreateExpenseInput,
  ): Promise<Result<{ expenseId: string; created: boolean }>> => {
    const performedById = ruleOwnerId;
    const isMember = await tab.isMember(input.tabId, performedById);
    if (!isMember) {
      return err("Not a member of this tab", 403);
    }

    const tabDetail = await tab.getWithMembers(input.tabId);
    if (!tabDetail) {
      return err("Tab not found", 404);
    }
    await ensureMemberParticipantsForTab(input.tabId);

    const paidByParticipantId =
      input.paidByParticipantId ??
      (input.paidById
        ? await getParticipantIdForTabUser(input.tabId, input.paidById)
        : null);
    if (!paidByParticipantId) {
      return err("Invalid payer", 400);
    }
    const payerParticipant = tabDetail.participants.find((p) => p.id === paidByParticipantId);
    if (!payerParticipant) {
      return err("Invalid payer", 400);
    }
    const paidByUserId = payerParticipant.userId;
    const payerOk =
      payerParticipant.kind === "placeholder" ||
      (!!paidByUserId && (await tab.isMember(input.tabId, paidByUserId)));
    if (!payerOk) {
      return err("Payer must be a tab participant", 400);
    }

    const participantKeyOrder =
      input.participantIds && input.participantIds.length > 0
        ? input.participantIds
        : tabDetail.participants.map((p) => p.id);

    const members = resolveLedgerMembers(tabDetail.participants, participantKeyOrder);

    if (members.length < 1) {
      return err("At least one person must be in the split", 400);
    }
    if (members.length === 1 && members[0]!.participantId === paidByParticipantId) {
      return err("Payer cannot be the only member of the split", 400);
    }

    const tabCurrency = (await tab.getCurrency(input.tabId)) ?? "USD";
    const expenseCurrency = (input.currency?.trim() || tabCurrency).toUpperCase();
    if (!(CURRENCY_CODES as readonly string[]).includes(expenseCurrency)) {
      return err("Invalid currency code", 400);
    }

    const conv = await convertToTabCurrency({
      originalAmount: input.amount,
      from: expenseCurrency,
      tabCurrency,
      asOfDate: input.expenseDate,
    });
    if (!conv.success) {
      return conv;
    }
    const amountTab = conv.data.amountTab;

    const splitResult = calculateSplits(amountTab, members, input.splitType, input.splits);
    if ("error" in splitResult) {
      return err(splitResult.error, 400);
    }
    const splits = splitResult.splits;

    const dataInput = {
      tabId: input.tabId,
      paidById: paidByUserId,
      paidByParticipantId,
      amount: amountTab,
      currency: expenseCurrency,
      originalAmount: input.amount,
      description: input.description,
      splitType: input.splitType,
      expenseDate: input.expenseDate,
      splits: splits.map((s) => ({
        participantId: s.participantId,
        userId: s.userId,
        amount: s.amount,
        weight: s.weight ?? undefined,
      })),
      performedById,
      recurringRuleId: ruleId,
      auditAction: "create_from_recurring",
      auditChanges: {
        recurringRuleId: ruleId,
        ruleTitle,
        occurrenceKey,
      } as Record<string, unknown>,
    };

    const tryRes = await recurringExpense.tryPostOccurrence(ruleId, occurrenceKey, dataInput);
    if (tryRes === null) {
      const existingId = await recurringExpense.getOccurrenceExpenseId(ruleId, occurrenceKey);
      if (!existingId) {
        return err("Could not create or resolve recurring occurrence", 500);
      }
      return ok({ expenseId: existingId, created: false });
    }
    const expenseId = tryRes.expenseId;

    const tabInfo = await tab.getTabInfoForNotifications(input.tabId, performedById);
    const payerUser = paidByUserId ? await userData.getById(paidByUserId) : null;
    const payerDisplayName = displayNameOf(payerUser) ?? payerParticipant.displayName;
    const ownerUser = await userData.getById(ruleOwnerId);
    const ruleOwnerName =
      displayNameOf(ownerUser) ??
      tabDetail.participants.find((p) => p.userId === ruleOwnerId)?.displayName ??
      null;
    const splitByParticipant = new Map(splits.map((s) => [s.participantId, s.amount]));

    const notifyAmount =
      expenseCurrency !== tabCurrency
        ? `${input.amount} ${expenseCurrency} (${amountTab} ${tabCurrency})`
        : String(amountTab);
    const currencySymbol = getCurrency(tabCurrency)?.symbol ?? "$";

    if (tabInfo) {
      await notifyExpenseAdded({
        tabId: input.tabId,
        expenseId,
        tabInfo,
        performedById,
        actorName: ruleOwnerName,
        payer: {
          userId: paidByUserId,
          participantId: paidByParticipantId,
          name: payerDisplayName,
        },
        members,
        splitByParticipant,
        amountTab,
        description: input.description,
        notifyAmount,
        currencySymbol,
        recurring: {
          recurringRuleId: ruleId,
          recurringRuleTitle: ruleTitle,
          ruleOwnerName,
          editRulePath: `/expense/recurring/${ruleId}`,
        },
      });
    }

    return ok({ expenseId, created: true });
  },

  update: async (
    tabId: string,
    expenseId: string,
    input: Omit<CreateExpenseInput, "tabId">,
    performedById: string,
  ): Promise<Result<void>> => {
    const existingExp = await expense.getById(expenseId);
    if (!existingExp || existingExp.tabId !== tabId) {
      return err("Expense not found", 404);
    }
    if (existingExp.deletedAt) {
      return err("Cannot edit a deleted expense", 400);
    }

    const isMember = await tab.isMember(tabId, performedById);
    if (!isMember) {
      return err("Not a member", 403);
    }

    const tabDetail = await tab.getWithMembers(tabId);
    if (!tabDetail) {
      return err("Tab not found", 404);
    }
    await ensureMemberParticipantsForTab(tabId);

    const paidByParticipantId =
      input.paidByParticipantId ??
      (input.paidById
        ? await getParticipantIdForTabUser(tabId, input.paidById)
        : null);
    if (!paidByParticipantId) {
      return err("Invalid payer", 400);
    }
    const payerParticipant = tabDetail.participants.find((p) => p.id === paidByParticipantId);
    if (!payerParticipant) {
      return err("Invalid payer", 400);
    }
    const paidByUserId = payerParticipant.userId;
    const payerOk =
      payerParticipant.kind === "placeholder" ||
      // Someone who left stays the payer of what they paid.
      paidByParticipantId === existingExp.paidByParticipantId ||
      (!!paidByUserId && (await tab.isMember(tabId, paidByUserId)));
    if (!payerOk) {
      return err("Payer must be a tab participant", 400);
    }

    const participantKeyOrder =
      input.participantIds && input.participantIds.length > 0
        ? input.participantIds
        : tabDetail.participants.map((p) => p.id);

    const members = resolveLedgerMembers(tabDetail.participants, participantKeyOrder);

    if (members.length < 1) {
      return err("At least one person must be in the split", 400);
    }
    if (members.length === 1 && members[0]!.participantId === paidByParticipantId) {
      return err("Payer cannot be the only member of the split", 400);
    }

    const tabCurrency = (await tab.getCurrency(tabId)) ?? "USD";
    const expenseCurrency = (input.currency?.trim() || tabCurrency).toUpperCase();
    if (!(CURRENCY_CODES as readonly string[]).includes(expenseCurrency)) {
      return err("Invalid currency code", 400);
    }

    const conv = await convertToTabCurrency({
      originalAmount: input.amount,
      from: expenseCurrency,
      tabCurrency,
      asOfDate: input.expenseDate,
    });
    if (!conv.success) {
      return conv;
    }
    const amountTab = conv.data.amountTab;

    const splitResult = calculateSplits(amountTab, members, input.splitType, input.splits);
    if ("error" in splitResult) {
      return err(splitResult.error, 400);
    }
    const splits = splitResult.splits;

    await expense.update(
      expenseId,
      tabId,
      {
        paidById: paidByUserId,
        paidByParticipantId,
        amount: amountTab,
        currency: expenseCurrency,
        originalAmount: input.amount,
        description: input.description,
        splitType: input.splitType,
        expenseDate: input.expenseDate,
        splits: splits.map((s) => ({
          participantId: s.participantId,
          userId: s.userId,
          amount: s.amount,
          weight: s.weight ?? undefined,
        })),
        performedById,
      },
      {
        amount: existingExp.amount.toString(),
        description: existingExp.description,
        paidById: existingExp.paidById,
        paidByParticipantId: existingExp.paidByParticipantId,
        expenseDate: existingExp.expenseDate,
        currency: existingExp.currency,
        originalAmount: existingExp.originalAmount.toString(),
      },
      existingExp.splits.map((s) => ({
        userId: s.userId,
        participantId: s.participantId,
        amount: String(s.amount),
        weight: s.weight != null ? String(s.weight) : undefined,
      })),
    );

    log("info", `Expense updated ${expenseId}`, {
      event: "expense.updated",
      expenseId,
      tabId,
      performedById,
      paidByUserId,
      paidByParticipantId,
      amount: amountTab,
      previousAmount: existingExp.amount,
      originalAmount: input.amount,
      tabCurrency,
      currency: expenseCurrency,
      splitType: input.splitType,
      expenseDate: formatExpenseLogDate(input.expenseDate),
      descriptionLength: input.description.length,
      amountChanged: amountTab !== Number(existingExp.amount),
      currencyChanged: expenseCurrency !== existingExp.currency,
      payerChanged:
        paidByUserId !== existingExp.paidById ||
        paidByParticipantId !== existingExp.paidByParticipantId,
      splitTypeChanged: input.splitType !== existingExp.splitType,
      ...splitSummary(splits),
    });

    const tabInfo = await tab.getTabInfoForNotifications(tabId, performedById);
    const fromUser = await userData.getById(performedById);
    const previousDescription = existingExp.description ?? "";
    const descriptionChanged =
      (input.description ?? previousDescription).trim() !== previousDescription.trim();
    const amountChanged = amountTab !== Number(existingExp.amount);

    const notifyAmount =
      expenseCurrency !== tabCurrency
        ? `${input.amount} ${expenseCurrency} (${amountTab} ${tabCurrency})`
        : String(amountTab);
    const currencySymbol = getCurrency(tabCurrency)?.symbol ?? "$";

    // Everyone whose balance this edit touches: the new split and payer, plus
    // anyone who was in the split or paid before and now isn't.
    const recipients = involvedUsers(members, {
      userId: paidByUserId,
      participantId: paidByParticipantId,
    });
    // Skip anyone who has since left the tab: they can't open it anyway.
    const currentMemberIds = new Set(tabDetail.members.map((m) => m.userId));
    const previouslyInvolved = new Set(
      [existingExp.paidById, ...existingExp.splits.map((s) => s.userId)].filter(
        (u): u is string => u != null && currentMemberIds.has(u),
      ),
    );
    const previousShareByUser = new Map(
      existingExp.splits
        .filter((s) => s.userId != null)
        .map((s) => [s.userId as string, Number(s.amount)]),
    );
    const splitByParticipant = new Map(splits.map((s) => [s.participantId, s.amount]));

    if (tabInfo && fromUser) {
      const createdAt = new Date();
      const userIds = new Set([...recipients.keys(), ...previouslyInvolved]);
      userIds.delete(performedById);
      for (const userId of userIds) {
        const participantId = recipients.get(userId);
        const isPayer = participantId != null && participantId === paidByParticipantId;
        const share = participantId != null ? splitByParticipant.get(participantId) : undefined;
        await notificationService.publishExpenseUpdatedToUser(userId, {
          tabId,
          expenseId,
          tabName: tabInfo.name,
          isDirect: tabInfo.isDirect,
          fromUserId: performedById,
          fromUserName:
            displayNameOf(fromUser) ??
            tabDetail.participants.find((p) => p.userId === performedById)?.displayName ??
            null,
          description: input.description ?? "",
          amount: notifyAmount,
          shareChanged:
            participantId != null &&
            (isPayer !== (existingExp.paidById === userId) ||
              (share ?? 0) !== (previousShareByUser.get(userId) ?? 0)),
          recipientOweAmount: isPayer ? undefined : share?.toString(),
          recipientIsPayer: isPayer || undefined,
          recipientOwedAmount: isPayer ? roundTo2(amountTab - (share ?? 0)).toString() : undefined,
          removedFromExpense: participantId == null || undefined,
          currencySymbol,
          descriptionChanged,
          amountChanged,
          previousDescription: existingExp.description ?? "",
          createdAt,
        });
      }
    }

    return ok(undefined);
  },

  delete: async (
    tabId: string,
    expenseId: string,
    userId: string,
  ): Promise<Result<void>> => {
    const exp = await expense.getById(expenseId);
    if (!exp || exp.tabId !== tabId) {
      return err("Expense not found", 404);
    }
    if (exp.deletedAt) {
      return err("Expense already deleted", 400);
    }

    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }

    await expense.delete(expenseId, tabId, userId);

    log("info", `Expense deleted ${expenseId}`, {
      event: "expense.deleted",
      expenseId,
      tabId,
      performedById: userId,
      amount: exp.amount,
      currency: exp.currency,
      splitCount: exp.splits.length,
      descriptionLength: exp.description.length,
    });

    const tabInfo = await tab.getTabInfoForNotifications(tabId, userId);
    const fromUser = await userData.getById(userId);
    const tabCurrency = (await tab.getCurrency(tabId)) ?? "USD";
    const currencySymbol = getCurrency(tabCurrency)?.symbol ?? "$";
    const deletedAt = new Date();
    const notifyUserIds = new Set<string>();
    if (exp.paidById) notifyUserIds.add(exp.paidById);
    for (const s of exp.splits) {
      if (s.userId) notifyUserIds.add(s.userId);
    }

    if (tabInfo && fromUser) {
      for (const participantId of notifyUserIds) {
        if (participantId !== userId) {
          await notificationService.publishExpenseDeletedToUser(participantId, {
            tabId,
            expenseId,
            tabName: tabInfo.name,
            isDirect: tabInfo.isDirect,
            fromUserId: userId,
            fromUserName: fromUser.name ?? null,
            description: exp.description,
            amount: exp.amount.toString(),
            currencySymbol,
            deletedAt,
            createdAt: deletedAt,
          });
        }
      }
    }

    return ok(undefined);
  },

  restore: async (
    tabId: string,
    expenseId: string,
    userId: string,
  ): Promise<Result<void>> => {
    const exp = await expense.getById(expenseId);
    if (!exp || exp.tabId !== tabId) {
      return err("Expense not found", 404);
    }
    if (!exp.deletedAt) {
      return err("Expense is not deleted", 400);
    }

    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }

    await expense.restore(expenseId, tabId, userId);

    log("info", `Expense restored ${expenseId}`, {
      event: "expense.restored",
      expenseId,
      tabId,
      userId,
    });

    const tabInfo = await tab.getTabInfoForNotifications(tabId, userId);
    const fromUser = await userData.getById(userId);
    const tabCurrency = (await tab.getCurrency(tabId)) ?? "USD";
    const currencySymbol = getCurrency(tabCurrency)?.symbol ?? "$";
    const restoredAt = new Date();
    // Same people as on delete: the payer and everyone in the split.
    const notifyUserIds = new Set<string>();
    if (exp.paidById) notifyUserIds.add(exp.paidById);
    for (const s of exp.splits) {
      if (s.userId) notifyUserIds.add(s.userId);
    }

    if (tabInfo && fromUser) {
      for (const participantId of notifyUserIds) {
        if (participantId !== userId) {
          await notificationService.publishExpenseRestoredToUser(participantId, {
            tabId,
            expenseId,
            tabName: tabInfo.name,
            isDirect: tabInfo.isDirect,
            fromUserId: userId,
            fromUserName: fromUser.name ?? null,
            description: exp.description,
            amount: exp.amount.toString(),
            currencySymbol,
            createdAt: restoredAt,
          });
        }
      }
    }

    return ok(undefined);
  },

  /**
   * Rows take the same fields as `create`, plus `splitsInExpenseCurrency: true`
   * when custom split amounts are in the row's currency, not the tab's.
   */
  createBulk: async (
    tabId: string,
    rawExpenses: Array<Record<string, unknown>>,
    userId: string,
    options?: {
      /** Write nothing unless every row is valid, and write all rows in one transaction. */
      atomic?: boolean;
    },
  ): Promise<
    Result<{
      imported: number;
      failed: number;
      errors?: string[];
      /** Ids of the created expenses, in row order (only rows that were written). */
      expenseIds: string[];
    }>
  > => {
    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }

    if (rawExpenses.length === 0) {
      return err("No expenses to import", 400);
    }

    const tabDetail = await tab.getWithMembers(tabId);
    if (!tabDetail) {
      return err("Tab not found", 404);
    }
    await ensureMemberParticipantsForTab(tabId);
    const tabInfo = await tab.getTabInfoForNotifications(tabId, userId);
    const fromUser = await userData.getById(userId);
    const tabCurrency = (await tab.getCurrency(tabId)) ?? "USD";

    const BATCH_SIZE = 500;
    const validated: Array<{
      tabId: string;
      paidById: string | null;
      paidByParticipantId: string;
      amount: string;
      currency: string;
      originalAmount: string;
      description: string;
      splitType: string;
      expenseDate: Date;
      splits: Array<{
        userId: string | null;
        participantId: string;
        amount: string;
        weight?: string;
      }>;
    }> = [];
    const errors: string[] = [];

    await warmFxRates(rawExpenses, tabCurrency);

    for (let i = 0; i < rawExpenses.length; i++) {
      const item = rawExpenses[i] as Record<string, unknown>;
      const parsed = createExpenseSchema.safeParse({
        ...item,
        tabId,
        paidById: item?.paidById ?? userId,
      });

      if (!parsed.success) {
        errors.push(`Row ${i + 1}: ${parsed.error.flatten().formErrors[0] ?? "Invalid"}`);
        continue;
      }

      const participantKeys =
        (item.participantIds as string[] | undefined) ??
        tabDetail.participants.map((p) => p.id);
      const members = resolveLedgerMembers(tabDetail.participants, participantKeys);

      if (members.length < 1) {
        errors.push(`Row ${i + 1}: At least one person must be in the split`);
        continue;
      }

      const paidByParticipantId =
        parsed.data.paidByParticipantId ??
        (parsed.data.paidById
          ? await getParticipantIdForTabUser(tabId, parsed.data.paidById)
          : null);
      const payerParticipant = paidByParticipantId
        ? tabDetail.participants.find((p) => p.id === paidByParticipantId)
        : undefined;
      if (!paidByParticipantId || !payerParticipant) {
        errors.push(`Row ${i + 1}: Invalid payer`);
        continue;
      }

      if (members.length === 1 && members[0]!.participantId === paidByParticipantId) {
        errors.push(`Row ${i + 1}: Payer cannot be the only member of the split`);
        continue;
      }

      const rowCurrency =
        (typeof item.currency === "string" && item.currency.trim()) ||
        parsed.data.currency?.trim() ||
        tabCurrency;
      const expenseCurrency = rowCurrency.toUpperCase();
      if (!(CURRENCY_CODES as readonly string[]).includes(expenseCurrency)) {
        errors.push(`Row ${i + 1}: Invalid currency code`);
        continue;
      }

      const conv = await convertToTabCurrency({
        originalAmount: parsed.data.amount,
        from: expenseCurrency,
        tabCurrency,
        asOfDate: parsed.data.expenseDate,
      });
      if (!conv.success) {
        errors.push(`Row ${i + 1}: ${conv.error}`);
        continue;
      }
      const amountTab = conv.data.amountTab;

      let inputSplits = parsed.data.splits;
      if (
        item.splitsInExpenseCurrency === true &&
        parsed.data.splitType === "custom" &&
        expenseCurrency !== tabCurrency &&
        inputSplits
      ) {
        const sum = inputSplits.reduce((acc, l) => acc + (l.amount ?? 0), 0);
        if (Math.abs(sum - parsed.data.amount) > 0.015) {
          errors.push(`Row ${i + 1}: Custom split amounts must sum to the expense total`);
          continue;
        }
        inputSplits = convertCustomSplits(inputSplits, parsed.data.amount, amountTab);
      }

      const splitResult = calculateSplits(
        amountTab,
        members,
        parsed.data.splitType,
        inputSplits,
      );
      if ("error" in splitResult) {
        errors.push(`Row ${i + 1}: ${splitResult.error}`);
        continue;
      }
      const splits = splitResult.splits;

      validated.push({
        tabId: parsed.data.tabId,
        // The payer's own account (null for a placeholder), not the default `userId`.
        paidById: payerParticipant.userId ?? null,
        paidByParticipantId,
        amount: amountTab.toString(),
        currency: expenseCurrency,
        originalAmount: parsed.data.amount.toString(),
        description: parsed.data.description,
        splitType: parsed.data.splitType,
        expenseDate: parsed.data.expenseDate,
        splits: splits.map((s) => ({
          userId: s.userId,
          participantId: s.participantId,
          amount: s.amount.toString(),
          weight: s.weight != null ? s.weight.toString() : undefined,
        })),
      });
    }

    if (options?.atomic && errors.length > 0) {
      return err(errors.join("; "), 400);
    }

    let imported = 0;
    const expenseIds: string[] = [];
    /** Written rows each user pays for or is split into. */
    const involvedCount = new Map<string, number>();
    const batchSize = options?.atomic ? Math.max(validated.length, 1) : BATCH_SIZE;
    for (let b = 0; b < validated.length; b += batchSize) {
      const batch = validated.slice(b, b + batchSize);
      const startIndex = b;
      try {
        const items = batch.map((v) => ({
          tabId: v.tabId,
          paidById: v.paidById,
          paidByParticipantId: v.paidByParticipantId,
          amount: v.amount,
          currency: v.currency,
          originalAmount: v.originalAmount,
          description: v.description,
          splitType: v.splitType,
          expenseDate: v.expenseDate,
          splits: v.splits,
        }));
        expenseIds.push(...((await expense.createBulk(items, userId)) ?? []));
        imported += batch.length;
        for (const v of batch) {
          const involved = new Set<string>();
          if (v.paidById) involved.add(v.paidById);
          for (const sp of v.splits) if (sp.userId) involved.add(sp.userId);
          for (const u of involved) involvedCount.set(u, (involvedCount.get(u) ?? 0) + 1);
        }
      } catch (e) {
        if (options?.atomic) throw e;
        const errMsg = e instanceof Error ? e.message : String(e);
        for (let i = 0; i < batch.length; i++) {
          errors.push(`Row ${startIndex + i + 1}: ${errMsg}`);
        }
      }
    }

    log("info", `Bulk expense import completed ${tabId}`, {
      event: "expense.bulk_import.completed",
      tabId,
      userId,
      submitted: rawExpenses.length,
      imported,
      failed: rawExpenses.length - imported,
    });

    // Only people some written row involves, each told how many involve them.
    if (imported > 0 && tabInfo && fromUser) {
      for (const [recipientId, count] of involvedCount) {
        if (recipientId === userId) continue;
        await notificationService.publishExpensesBulkImportedToUser(recipientId, {
          tabId,
          tabName: tabInfo.name,
          fromUserId: userId,
          fromUserName: fromUser.name ?? null,
          count: imported,
          involvedCount: count,
          createdAt: new Date(),
        });
      }
    }

    return ok({
      imported,
      failed: rawExpenses.length - imported,
      errors: errors.length > 0 ? errors : undefined,
      expenseIds,
    });
  },

  addReaction: async (
    tabId: string,
    expenseId: string,
    emoji: string,
    userId: string,
  ): Promise<Result<void>> => {
    if (!emoji || typeof emoji !== "string") {
      return err("Invalid emoji", 400);
    }
    const trimmed = emoji.trim();
    if (trimmed.length === 0 || trimmed.length > 32) {
      return err("Invalid emoji", 400);
    }

    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }

    const exp = await expense.getById(expenseId);
    if (!exp || exp.tabId !== tabId) {
      return err("Expense not found", 404);
    }

    await expense.addOrUpdateReaction(expenseId, userId, trimmed);

    const tabInfo = await tab.getTabInfoForNotifications(tabId, userId);
    const fromUser = await userData.getById(userId);
    const rawNotifyIds = [exp.paidById, ...exp.splits.map((s) => s.userId)];
    const participantIds = [
      ...new Set(
        rawNotifyIds.filter((id): id is string => id != null && id !== "" && id !== userId),
      ),
    ];

    if (tabInfo && fromUser) {
      for (const participantId of participantIds) {
        await notificationService.publishExpenseReactionToUser(participantId, {
          tabId,
          expenseId,
          tabName: tabInfo.name,
          isDirect: tabInfo.isDirect,
          fromUserId: userId,
          fromUserName: fromUser.name ?? null,
          description: exp.description,
          amount: exp.amount.toString(),
          emoji: trimmed,
          createdAt: new Date(),
        });
      }
    }

    return ok(undefined);
  },

  removeReaction: async (
    tabId: string,
    expenseId: string,
    userId: string,
  ): Promise<Result<void>> => {
    const isMember = await tab.isMember(tabId, userId);
    if (!isMember) {
      return err("Not a member", 403);
    }

    const exp = await expense.getById(expenseId);
    if (!exp || exp.tabId !== tabId) {
      return err("Expense not found", 404);
    }

    await expense.removeReaction(expenseId, userId);
    return ok(undefined);
  },
};
