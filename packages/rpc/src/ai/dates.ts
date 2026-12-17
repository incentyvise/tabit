/** Today's date (YYYY-MM-DD) in a timezone. */
export function dateKeyIn(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function shiftDateKey(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** True for a real calendar day: "2026-02-30" is not one. */
export function isDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const d = new Date(`${key}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

/** A date the way people say it. The model only copies the parts; the counting happens here. */
export type SpokenDate = {
  /** 1 is yesterday, 0 today, -1 tomorrow. */
  daysAgo: number | null;
  weekday: (typeof WEEKDAYS)[number] | null;
  day: number | null;
  month: number | null;
  year: number | null;
};

/** The nearest matching day before today, or after it when the text is about the future. Null if there is none. */
export function spokenDateKey(d: SpokenDate, today: string, future: boolean): string | null {
  if (d.day != null) {
    const [y, m] = today.split("-").map(Number) as [number, number];
    const pad = (n: number, width: number) => String(n).padStart(width, "0");
    // Step through months (or years) away from today. A 29 February can be 8 years off.
    for (let i = 0; i <= 8; i++) {
      const step = future ? i : -i;
      const month = d.month ?? ((m - 1 + step + 24) % 12) + 1;
      const year = d.year ?? (d.month != null ? y + step : y + Math.floor((m - 1 + step) / 12));
      const key = `${pad(year, 4)}-${pad(month, 2)}-${pad(d.day, 2)}`;
      if (isDateKey(key) && (d.year != null || (future ? key >= today : key <= today))) return key;
    }
    return null;
  }
  if (d.weekday) {
    const now = new Date(`${today}T12:00:00Z`).getUTCDay();
    const want = WEEKDAYS.indexOf(d.weekday);
    return shiftDateKey(today, future ? (want - now + 6) % 7 + 1 : -((now - want + 6) % 7 + 1));
  }
  if (d.daysAgo != null && Number.isInteger(d.daysAgo) && Math.abs(d.daysAgo) <= 3660) {
    return shiftDateKey(today, -d.daysAgo);
  }
  return null;
}
