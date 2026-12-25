import type { ReactNode } from "react";
import { ArrowRight, Repeat2 } from "lucide-react";
import { Face, type Person } from "@/components/face";
import { SignedAmount } from "@/components/rows";
import type { ExpenseListItem, Settlement } from "@/lib/domain-types";
import { formatAmount, formatAmountWithCurrencyCode } from "@/lib/format-amount";
import { Link } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** What one expense means for the viewer; null when they're not part of it. */
export function yourPart(expense: ExpenseListItem, userId: string): number | null {
  const share = expense.splits.find((s) => s.userId === userId)?.amount;
  if (expense.paidById === userId) return expense.amount - (share ?? 0);
  return share == null ? null : -share;
}

/** Someone as the feed shows them. */
export type FeedPerson = { name: string; person: Person };

export function DayDivider({ children }: { children: ReactNode }) {
  return <h2 className="pb-px pt-2.5 text-center text-sm text-muted-foreground">{children}</h2>;
}

/** An expense as a message: yours on the right, everyone else's on the left. */
export function ExpenseBubble({
  expense,
  currency,
  userId,
  payer,
  highlighted = false,
  onShowReactions,
}: {
  expense: ExpenseListItem;
  /** The tab's currency, which `expense.amount` is in. */
  currency: string;
  userId: string;
  payer: FeedPerson;
  highlighted?: boolean;
  onShowReactions: (expense: ExpenseListItem) => void;
}) {
  const mine = expense.paidById === userId;
  const deleted = !!expense.deletedAt;
  const part = yourPart(expense, userId);
  const reactions = deleted ? [] : expense.reactions;
  const reactionCount = reactions.reduce((n, r) => n + r.count, 0);

  return (
    <div
      data-expense-id={expense.id}
      className={cn(
        "flex items-end gap-2",
        mine && "justify-end",
        reactionCount > 0 && "mb-[11px]",
        deleted && "opacity-60",
      )}
    >
      {!mine && <Face person={payer.person} size={30} />}
      <div className="relative w-[78%] max-w-[360px] min-w-0">
        <Link
          to={`/tabs/${expense.tabId}/expenses/${expense.id}`}
          className={cn(
            "flex min-h-[60px] items-center gap-3.5 rounded-[20px] px-4 py-2.5 transition-[transform,box-shadow] duration-300 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link",
            mine ? "rounded-br-md bg-primary" : "rounded-bl-md bg-card",
            highlighted && "shadow-[0_0_0_3px_var(--background),0_0_0_6px_var(--link)]",
          )}
        >
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-medium leading-snug">
              <span className={cn("line-clamp-2 [overflow-wrap:anywhere]", deleted && "line-through")}>
                {expense.description}
              </span>
              {expense.recurringRuleId && (
                <Repeat2 size={15} className="shrink-0" aria-label="Repeats" />
              )}
            </span>
            <span
              className={cn(
                "block truncate text-sm",
                mine ? "text-primary-label" : "text-muted-foreground",
              )}
            >
              {deleted && "Deleted · "}
              {payer.name} paid {formatAmount(expense.amount, currency)}
              {expense.currency !== currency &&
                ` (${formatAmountWithCurrencyCode(expense.originalAmount, expense.currency)})`}
            </span>
          </span>
          {!deleted &&
            (part === null ? (
              <span className="text-sm text-muted-foreground">Not yours</span>
            ) : (
              <SignedAmount
                amount={part}
                currency={currency}
                settledLabel="Even"
                className={mine ? "text-white" : undefined}
              />
            ))}
        </Link>
        {reactionCount > 0 && (
          <button
            type="button"
            aria-label={`${reactionCount} ${reactionCount === 1 ? "reaction" : "reactions"}, show who`}
            onClick={() => onShowReactions(expense)}
            // The chip is small; the padding makes it easier to hit.
            className="absolute -bottom-6 left-1.5 p-2 pb-1 focus-visible:outline-2 focus-visible:outline-link"
          >
            <span className="flex h-[26px] items-center gap-1 rounded-full border-2 border-background bg-[#33363d] px-2 text-[13px] font-medium">
              {reactions.map((r) => r.emoji).join("")} {reactionCount}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

/** A payment: a strip across the middle, nobody's message. */
export function PaymentStrip({
  settlement,
  currency,
  from,
  to,
}: {
  settlement: Settlement;
  currency: string;
  from: FeedPerson;
  to: FeedPerson;
}) {
  const foreign =
    settlement.currency &&
    settlement.currency !== currency &&
    settlement.originalAmount != null;
  return (
    <Link
      to={`/tabs/${settlement.tabId}/settlements/${settlement.id}`}
      className="flex min-h-[50px] items-center gap-2 rounded-full bg-positive-panel px-[18px] py-1.5 text-[#c4f0da] transition-transform active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-link"
    >
      <Face person={from.person} size={26} />
      <ArrowRight size={14} className="shrink-0" aria-hidden />
      <Face person={to.person} size={26} />
      <span className="ml-1 min-w-0 flex-1 truncate">
        {from.name} paid {to.name === "You" ? "you" : to.name}
      </span>
      <span className="text-right font-semibold leading-tight">
        {formatAmount(settlement.amount, currency)}
        {foreign && (
          <span className="block text-[13px] font-normal text-positive-label">
            {formatAmountWithCurrencyCode(settlement.originalAmount!, settlement.currency)}
          </span>
        )}
      </span>
    </Link>
  );
}
