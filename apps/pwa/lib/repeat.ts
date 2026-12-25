import type { PendingRecurringRuleWithoutTemplate, RecurringSchedule } from "models";

/**
 * How an expense repeats. The expense itself is the first one, so the start is
 * filled in from its date when it's saved. An empty `anchorDate` means the same.
 */
export type Repeat = Omit<PendingRecurringRuleWithoutTemplate, "startsOn">;

export function startRepeat(repeat: Repeat, startsOn: string): PendingRecurringRuleWithoutTemplate {
  const { schedule } = repeat;
  return {
    ...repeat,
    startsOn,
    schedule:
      schedule.type === "interval_days"
        ? { ...schedule, anchorDate: schedule.anchorDate || startsOn }
        : schedule,
  };
}

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Calendar day as YYYY-MM-DD on this device. */
export function dateKey(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function dateFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

/** The day it is where the user lives (their chosen time zone), as YYYY-MM-DD. */
export function dayInZone(now: Date, timeZone?: string | null): string {
  if (timeZone?.trim()) {
    try {
      // The Swedish format is YYYY-MM-DD.
      return new Intl.DateTimeFormat("sv-SE", { timeZone: timeZone.trim() }).format(now);
    } catch {
      // unknown zone: the device's day is the best guess
    }
  }
  return dateKey(now);
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** "Monthly on the 24th", "Every 14 days", "Weekly on Mon and Thu". */
export function scheduleLabel(schedule: RecurringSchedule): string {
  if (schedule.type === "monthly_nth") {
    return `Monthly on the ${ordinal(schedule.dayOfMonth)}`;
  }
  if (schedule.type === "interval_days") {
    return schedule.intervalDays === 1 ? "Every day" : `Every ${schedule.intervalDays} days`;
  }
  const days = [...schedule.weekdays].sort((a, b) => a - b);
  if (days.length === 7) return "Every day";
  const names = days.map((d) => WEEKDAYS[d - 1]!.slice(0, 3));
  return `Weekly on ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}`;
}
