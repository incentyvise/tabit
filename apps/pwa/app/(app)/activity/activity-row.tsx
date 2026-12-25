import type { ReactNode } from "react";
import { Banknote, GitMerge, Users } from "lucide-react";
import { Face } from "@/components/face";
import { McpSourceBadge } from "@/components/mcp-source-badge";
import { IconBubble, Row, SignedAmount } from "@/components/rows";
import { getDisplayName } from "@/lib/display-name";
import type { ActivityItem } from "@/lib/domain-types";
import { formatAmount, formatAmountWithCurrencyCode } from "@/lib/format-amount";
import { formatShortEntryDate } from "@/lib/format-date";

/** "with Maya" in a friend's tab, "in Lisbon weekend" in a group. */
function place(item: ActivityItem): string {
  return item.tabIsDirect && item.directOtherUser
    ? `with ${getDisplayName(item.directOtherUser)}`
    : `in ${item.tabName}`;
}

export function ActivityRow({
  item,
  userId,
  showDate = false,
}: {
  item: ActivityItem;
  userId: string;
  /** For lists that aren't grouped by day. */
  showDate?: boolean;
}) {
  const date = showDate
    ? `${formatShortEntryDate(
        item.type === "expense"
          ? item.expenseDate
          : item.type === "settlement"
            ? item.settlementDate
            : item.createdAt,
      )} · `
    : "";
  if (item.type === "placeholder_merge") {
    return (
      <Row
        to={`/tabs/${item.tabId}`}
        icon={<IconBubble icon={GitMerge} />}
        title={`${item.placeholderDisplayName} is now ${item.targetDisplayName}`}
        subtitle={`${date}Merged ${place(item)} by ${getDisplayName(
          {
            id: item.performedByUserId,
            name: item.performedByName,
            username: item.performedByUsername,
            email: item.performedByEmail,
          },
          userId,
        ).replace(/^You$/, "you")}`}
      />
    );
  }

  const converted = (original: number | null, currency: string | null): ReactNode =>
    original != null &&
    currency &&
    currency !== item.tabCurrency && (
      <span className="block text-sm font-normal text-muted-foreground">
        {formatAmountWithCurrencyCode(original, currency)}
      </span>
    );

  if (item.type === "settlement") {
    const from = getDisplayName(
      {
        id: item.fromUserId ?? undefined,
        name: item.fromUserName,
        username: item.fromUserUsername,
        email: item.fromUserEmail,
      },
      userId,
    );
    const to = getDisplayName(
      {
        id: item.toUserId ?? undefined,
        name: item.toUserName,
        username: item.toUserUsername,
        email: item.toUserEmail,
      },
      userId,
    );
    return (
      <Row
        to={`/tabs/${item.tabId}/settlements/${item.id}`}
        icon={<IconBubble icon={Banknote} tone="positive" />}
        title={`${from} paid ${to.replace(/^You$/, "you")}`}
        subtitle={
          <>
            {date}Settled up {place(item)} <McpSourceBadge client={item.viaMcpClient} />
          </>
        }
        right={
          <span className="text-right font-semibold">
            {formatAmount(item.amount, item.tabCurrency)}
            {converted(item.originalAmount, item.settlementCurrency)}
          </span>
        }
      />
    );
  }

  const youPaid = item.paidById === userId;
  const share = item.yourShare ?? 0;
  const forYou = youPaid ? item.amount - share : -share;
  const payer = getDisplayName(
    {
      id: item.paidById ?? undefined,
      name: item.paidByName,
      username: item.paidByUsername,
      email: item.paidByEmail,
    },
    userId,
  );
  return (
    <Row
      to={`/tabs/${item.tabId}/expenses/${item.id}`}
      className={item.deletedAt ? "opacity-60" : undefined}
      icon={
        item.paidById || item.paidByParticipantId ? (
          <Face
            size={40}
            person={{
              id: item.paidById ?? item.paidByParticipantId!,
              name: item.paidByName,
              placeholder: !item.paidById,
            }}
          />
        ) : (
          <IconBubble icon={Users} />
        )
      }
      title={item.description}
      subtitle={
        <>
          {date}
          {item.deletedAt && "Deleted · "}
          {payer} paid {formatAmount(item.amount, item.tabCurrency)} {place(item)}{" "}
          <McpSourceBadge client={item.viaMcpClient} />
        </>
      }
      right={
        <span className="text-right">
          {item.deletedAt ? (
            <span className="text-muted-foreground line-through">
              {formatAmount(item.amount, item.tabCurrency)}
            </span>
          ) : (
            <SignedAmount
              amount={forYou}
              currency={item.tabCurrency}
              settledLabel="Not yours"
            />
          )}
          {converted(item.originalAmount, item.expenseCurrency)}
        </span>
      }
    />
  );
}
