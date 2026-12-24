import { differenceInCalendarDays, format, isSameYear } from "date-fns";
import type { ActivityItem } from "@/lib/domain-types";
import { toEntryDate } from "@/lib/format-date";

/** "Today", "Yesterday", "Sat 19 Dec", with the year when it isn't this one. */
export function dayLabel(date: Date, now = new Date()): string {
  const ago = differenceInCalendarDays(now, date);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return format(date, isSameYear(date, now) ? "EEE d MMM" : "EEE d MMM yyyy");
}

/** The date the feed is ordered by. */
function itemDay(item: ActivityItem): Date {
  if (item.type === "expense") return toEntryDate(item.expenseDate);
  if (item.type === "settlement") return toEntryDate(item.settlementDate);
  return new Date(item.createdAt);
}

/** Consecutive items of the same day under one label, order kept. */
export function groupByDay(
  items: readonly ActivityItem[],
  now = new Date(),
): Array<{ label: string; items: ActivityItem[] }> {
  const days: Array<{ label: string; items: ActivityItem[] }> = [];
  for (const item of items) {
    const label = dayLabel(itemDay(item), now);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(item);
    else days.push({ label, items: [item] });
  }
  return days;
}
