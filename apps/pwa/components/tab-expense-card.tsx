import { BanknoteArrowUp, CalendarSync } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { getDisplayName } from "@/lib/display-name";
import { UserAvatar } from "@/components/user-avatar";
import {
  formatAmount,
  formatAmountWithCurrencyCode,
} from "@/lib/format-amount";
import { formatRelativeCalendarDate } from "@/lib/format-date";
import { ExpenseReactions } from "@/components/expense-reactions";
import { ExpenseYourBalance } from "@/components/expense-your-balance";
import type { Expense } from "@/lib/domain-types";

function splitIsForPayer(s: Expense["splits"][number], expense: Expense): boolean {
  if (expense.paidById != null && s.userId === expense.paidById) return true;
  if (
    expense.paidByParticipantId != null &&
    s.participantId === expense.paidByParticipantId
  ) {
    return true;
  }
  return false;
}

export type TabMemberUser = {
  id: string;
  email?: string;
  name?: string | null;
  username?: string | null;
};

type TabExpenseCardProps = {
  expense: Expense;
  tabCurrency: string;
  tabId: string;
  isDirect: boolean;
  currentUserId: string;
  /** Current viewer's member participant id on this tab, when known. */
  currentUserParticipantId?: string | null;
  getMemberUser: (userId: string) => TabMemberUser;
};

export function TabExpenseCard({
  expense: item,
  tabCurrency,
  tabId,
  isDirect,
  currentUserId,
  currentUserParticipantId = null,
  getMemberUser,
}: TabExpenseCardProps) {
  const isRecurring = Boolean(item.recurringRuleId);
  const yourShare =
    item.splits.find(
      (s) =>
        s.userId === currentUserId ||
        (!!currentUserParticipantId &&
          s.participantId === currentUserParticipantId),
    )?.amount ?? null;

  return (
    <Card
      className={`cursor-pointer hover:bg-muted/50 ${
        item.deletedAt ? "opacity-60" : ""
      }`}
    >
      <CardContent className="flex flex-col gap-1 p-4">
        {!isDirect ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <BanknoteArrowUp
                  className={`h-5 w-5 shrink-0 ${
                    item.deletedAt
                      ? "text-muted-foreground"
                      : "text-negative"
                  }`}
                />
                <span
                  className={`min-w-0 flex-1 font-medium text-sm ${
                    item.deletedAt ? "text-muted-foreground" : ""
                  }`}
                >
                  {item.description}
                </span>
                {item.deletedAt && (
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    Deleted
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {isRecurring && (
                  <CalendarSync
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-label="Recurring expense"
                  />
                )}
                <span
                  className={`text-sm font-medium tabular-nums ${
                    item.deletedAt
                      ? "text-muted-foreground"
                      : "text-foreground"
                  }`}
                >
                  {formatAmount(item.amount, tabCurrency)}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 mb-0 min-w-0">
                Paid by{" "}
                <span className="inline-flex items-center gap-1.5">
                  <UserAvatar userId={item.paidBy.id} size="xs" />
                  {getDisplayName(getMemberUser(item.paidBy.id), currentUserId)}
                </span>
              </p>
              {item.currency !== tabCurrency ? (
                <span className="text-sm font-normal text-muted-foreground tabular-nums shrink-0 text-right">
                  {formatAmountWithCurrencyCode(
                    item.originalAmount,
                    item.currency,
                  )}
                </span>
              ) : null}
            </div>
            <div className="flex items-end justify-between gap-3 pt-0.5">
              <p className="text-xs text-muted-foreground min-w-0">
                {formatRelativeCalendarDate(item.expenseDate)}
              </p>
              <div className="flex items-center gap-2">
                <ExpenseYourBalance
                  expenseAmount={item.amount}
                  tabCurrency={tabCurrency}
                  paidById={item.paidById}
                  paidByParticipantId={item.paidByParticipantId}
                  currentUserId={currentUserId}
                  currentUserParticipantId={currentUserParticipantId}
                  yourShare={yourShare}
                  deleted={!!item.deletedAt}
                />
                {!item.deletedAt && (
                  <ExpenseReactions
                    expenseId={item.id}
                    tabId={tabId}
                    reactions={item.reactions ?? []}
                    currentUserId={currentUserId}
                    compact
                    getDisplayName={(userId) =>
                      getDisplayName(getMemberUser(userId), currentUserId)
                    }
                  />
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <BanknoteArrowUp
                  className={`h-5 w-5 shrink-0 ${
                    item.deletedAt
                      ? "text-muted-foreground"
                      : "text-negative"
                  }`}
                />
                <span
                  className={`min-w-0 flex-1 font-medium text-sm ${
                    item.deletedAt ? "text-muted-foreground" : ""
                  }`}
                >
                  {item.description}
                </span>
                {item.deletedAt && (
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    Deleted
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {isRecurring && (
                  <CalendarSync
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-label="Recurring expense"
                  />
                )}
                <span
                  className={`text-sm font-medium ${
                    item.deletedAt
                      ? "text-muted-foreground"
                      : "text-foreground"
                  }`}
                >
                  {formatAmount(item.amount, tabCurrency)}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                Paid by{" "}
                <span className="inline-flex items-center gap-1.5">
                  <UserAvatar userId={item.paidBy.id} size="xs" />
                  {getDisplayName(getMemberUser(item.paidBy.id), currentUserId)}
                </span>
                <span>· {formatRelativeCalendarDate(item.expenseDate)}</span>
              </p>
              {item.currency !== tabCurrency ? (
                <span className="text-sm font-normal text-muted-foreground tabular-nums shrink-0 text-right">
                  {formatAmountWithCurrencyCode(
                    item.originalAmount,
                    item.currency,
                  )}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {item.splits
                  .filter((s) => !splitIsForPayer(s, item))
                  .map((s) => {
                    const owesCurrentUser =
                      item.paidById === currentUserId ||
                      (!!item.paidByParticipantId &&
                        !!currentUserParticipantId &&
                        item.paidByParticipantId === currentUserParticipantId);
                    const currentUserOwes =
                      s.userId === currentUserId ||
                      (!!currentUserParticipantId &&
                        s.participantId === currentUserParticipantId);
                    const amountClass = owesCurrentUser
                      ? "text-positive"
                      : currentUserOwes
                        ? "text-negative"
                        : "text-muted-foreground";
                    return (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1.5"
                      >
                        <UserAvatar userId={s.user.id} size="xs" />
                        {getDisplayName(getMemberUser(s.user.id), currentUserId)}{" "}
                        {currentUserOwes ? "owe" : "owes"}{" "}
                        {getDisplayName(getMemberUser(item.paidBy.id), currentUserId)}{" "}
                        <span className={amountClass}>
                          {item.splitType === "percent" && s.weight != null ? (
                            <>
                              {Number(s.weight) % 1 === 0
                                ? String(Number(s.weight))
                                : Number(s.weight).toFixed(2)}
                              % — {formatAmount(s.amount, tabCurrency)}
                            </>
                          ) : item.splitType === "shares" && s.weight != null ? (
                            <>
                              {Math.round(Number(s.weight))} share
                              {Math.round(Number(s.weight)) === 1 ? "" : "s"} —{" "}
                              {formatAmount(s.amount, tabCurrency)}
                            </>
                          ) : (
                            formatAmount(s.amount, tabCurrency)
                          )}
                        </span>
                      </span>
                    );
                  })}
              </div>
              {!item.deletedAt && (
                <ExpenseReactions
                  expenseId={item.id}
                  tabId={tabId}
                  reactions={item.reactions ?? []}
                  currentUserId={currentUserId}
                  compact
                  getDisplayName={(userId) =>
                    getDisplayName(getMemberUser(userId), currentUserId)
                  }
                />
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
