import { format, formatDistanceToNowStrict } from "date-fns";

export type DateLike = Date | string | number | null | undefined;

export function toDate(value: DateLike): Date | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value: DateLike): string {
  const d = toDate(value);
  return d ? format(d, "d MMM yyyy") : "—";
}

export function fmtDateTime(value: DateLike): string {
  const d = toDate(value);
  return d ? format(d, "d MMM yyyy, HH:mm") : "—";
}

/** "3 hours ago", or "in 2 days" for what is still to come. */
export function fmtAgo(value: DateLike): string {
  const d = toDate(value);
  if (!d) return "Never";
  if (Math.abs(Date.now() - d.getTime()) < 45_000) return "Just now";
  return formatDistanceToNowStrict(d, { addSuffix: true });
}

export function fmtNumber(n: number | null | undefined): string {
  return n == null ? "—" : new Intl.NumberFormat().format(n);
}

export function fmtCompact(n: number): string {
  return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function fmtMoney(amount: number | null | undefined, currency?: string | null): string {
  if (amount == null) return "—";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency ?? "USD" }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency ?? ""}`.trim();
  }
}

export function fmtPercent(part: number, whole: number): string {
  if (!whole) return "—";
  const p = (part / whole) * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
}

export function fmtMs(ms: number | null | undefined): string {
  if (ms == null) return "—";
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function fmtDuration(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return m ? `${m}m` : `${Math.floor(seconds)}s`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmtNumber(n)} ${n === 1 ? one : many}`;
}

/** Change against the period before. Null when there is nothing to compare with. */
export function change(value: number, previous: number): { percent: number; up: boolean } | null {
  if (previous === 0) return null;
  const percent = Math.round(((value - previous) / previous) * 100);
  return { percent: Math.abs(percent), up: percent >= 0 };
}

export function displayName(u: { name?: string | null; username?: string | null; email?: string | null }): string {
  return u.name || (u.username ? `@${u.username}` : "") || u.email || "Unknown";
}

/** Friend tabs have no name of their own that means anything: they are the two people. */
export function tabTitle(t: { name: string; isDirect: boolean; memberNames?: string | null }): string {
  return t.isDirect ? (t.memberNames ?? "Friend tab") : t.name;
}

/** Short browser/OS label from a user agent string. */
export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return "Unknown device";
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "unknown system";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\/|FxiOS\//.test(ua)
      ? "Firefox"
      : /Chrome\/|CriOS\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  return `${browser} on ${os}`;
}
