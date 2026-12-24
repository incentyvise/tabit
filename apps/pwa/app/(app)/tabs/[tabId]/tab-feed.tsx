import { Fragment, useState } from "react";
import { DayDivider, ExpenseBubble, PaymentStrip } from "@/components/feed";
import { ReactionBar, ReactionPeople } from "@/components/expense-reactions";
import { Sheet, useSheet } from "@/components/sheet";
import { feedDays, type FeedEntry } from "./use-tab-feed";
import type { TabView } from "./use-tab";

/** Expenses and payments with day labels. Pass entries newest first. */
export function TabFeed({
  entries,
  view,
  oldestFirst = false,
  highlighted,
}: {
  entries: readonly FeedEntry[];
  view: TabView;
  oldestFirst?: boolean;
  highlighted?: ReadonlySet<string>;
}) {
  const { currency, userId, tab, mentioned, findPerson } = view;
  const reactions = useSheet("reactions");
  const [reactingTo, setReactingTo] = useState<string | null>(null);
  const reacted = entries.flatMap((e) =>
    e.type === "expense" && e.id === reactingTo ? [e.expense] : [],
  )[0];
  const days = feedDays(oldestFirst ? [...entries].reverse() : entries);

  return (
    <>
      {days.map((day) => (
        <Fragment key={`${day.label}:${day.entries[0]!.id}`}>
          <DayDivider>{day.label}</DayDivider>
          {day.entries.map((entry) =>
            entry.type === "expense" ? (
              <ExpenseBubble
                key={entry.id}
                expense={entry.expense}
                currency={currency}
                userId={userId}
                payer={mentioned(entry.expense.paidById, entry.expense.paidBy)}
                highlighted={highlighted?.has(entry.id)}
                onShowReactions={(e) => {
                  setReactingTo(e.id);
                  reactions.show();
                }}
              />
            ) : (
              <PaymentStrip
                key={entry.id}
                settlement={entry.settlement}
                currency={currency}
                from={mentioned(entry.settlement.fromUserId, entry.settlement.fromUser)}
                to={mentioned(entry.settlement.toUserId, entry.settlement.toUser)}
              />
            ),
          )}
        </Fragment>
      ))}
      <Sheet sheet={reactions} title={reacted?.description ?? "Reactions"}>
        {reacted && tab && (
          <>
            <ReactionBar
              className="mt-3"
              tabId={tab.id}
              expenseId={reacted.id}
              reactions={reacted.reactions}
              currentUserId={userId}
            />
            <ReactionPeople
              reactions={reacted.reactions}
              nameOf={(id) => findPerson(id)?.name ?? "Someone"}
            />
          </>
        )}
      </Sheet>
    </>
  );
}
