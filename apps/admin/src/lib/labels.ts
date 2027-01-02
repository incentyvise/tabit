/** Words for the codes the database holds. */

export type Tone = "neutral" | "primary" | "positive" | "warning" | "negative";

const sentence = (code: string) => {
  const words = code.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const LEDGER_ACTIONS: Record<string, [string, Tone]> = {
  "expense:create": ["Added an expense", "positive"],
  "expense:create_from_recurring": ["Posted a repeating expense", "positive"],
  "expense:update": ["Changed an expense", "warning"],
  "expense:delete": ["Deleted an expense", "negative"],
  "expense:restore": ["Restored an expense", "positive"],
  "expense:placeholder_merge": ["Moved an expense to a member", "neutral"],
  "settlement:create": ["Recorded a payment", "positive"],
  "settlement:update": ["Changed a payment", "warning"],
  "settlement:delete": ["Deleted a payment", "negative"],
  "tab:placeholder_merged": ["Merged a placeholder into a member", "neutral"],
};

export function ledgerAction(source: string, action: string): { label: string; tone: Tone } {
  const [label, tone] = LEDGER_ACTIONS[`${source}:${action}`] ?? [`${sentence(action)} (${source})`, "neutral" as const];
  return { label, tone };
}

const ADMIN_ACTIONS: Record<string, [string, Tone]> = {
  note: ["Wrote a note", "neutral"],
  delete_note: ["Deleted a note", "warning"],
  ban: ["Banned", "negative"],
  unban: ["Unbanned", "positive"],
  impersonate: ["Opened the account of", "warning"],
  stop_impersonating: ["Left the account of", "neutral"],
  edit_profile: ["Edited the profile of", "warning"],
  revoke_session: ["Signed out a device of", "warning"],
  revoke_all_sessions: ["Signed out everywhere", "warning"],
  disconnect_app: ["Disconnected an app of", "warning"],
  remove_push_device: ["Removed a push device of", "warning"],
  disable_app: ["Turned off the app", "negative"],
  enable_app: ["Turned on the app", "positive"],
  disable_webhook: ["Turned off the webhook", "negative"],
  enable_webhook: ["Turned on the webhook", "positive"],
  retry_job: ["Retried a job in", "neutral"],
  promote_job: ["Ran a waiting job in", "neutral"],
  remove_job: ["Removed a job from", "negative"],
  retry_failed_jobs: ["Retried all failed jobs in", "neutral"],
  pause_queue: ["Paused the queue", "warning"],
  resume_queue: ["Resumed the queue", "positive"],
  draft_announcement: ["Drafted the announcement", "neutral"],
  publish_announcement: ["Published the announcement", "warning"],
  run_job: ["Ran the scheduled job", "neutral"],
};

export function adminAction(action: string): { label: string; tone: Tone } {
  const [label, tone] = ADMIN_ACTIONS[action] ?? [sentence(action), "neutral" as const];
  return { label, tone };
}

const STATUSES: Record<string, [string, Tone]> = {
  active: ["Active", "positive"],
  overdue: ["Overdue", "negative"],
  paused_user: ["Paused by owner", "neutral"],
  paused_needs_fix: ["Needs a fix", "negative"],
  failing: ["Failing", "warning"],
  disabled: ["Off", "negative"],
  succeeded: ["Delivered", "positive"],
  success: ["Success", "positive"],
  low_confidence: ["Unsure", "warning"],
  parse_error: ["Unreadable answer", "negative"],
  error: ["Error", "negative"],
  failed: ["Failed", "negative"],
  retrying: ["Retrying", "warning"],
  gone: ["Address gone", "negative"],
  dropped: ["Dropped", "neutral"],
  skipped: ["Not needed", "neutral"],
  pending: ["Pending", "primary"],
  accepted: ["Accepted", "positive"],
  rejected: ["Declined", "neutral"],
  open: ["Open", "primary"],
  expired: ["Expired", "neutral"],
};

export function status(code: string): { label: string; tone: Tone } {
  const [label, tone] = STATUSES[code] ?? [sentence(code), "neutral" as const];
  return { label, tone };
}

export const SPLIT_TYPES: Record<string, string> = {
  equal: "Equally",
  custom: "By amount",
  percent: "By percent",
  shares: "By shares",
};

export const splitType = (code: string) => SPLIT_TYPES[code] ?? sentence(code);

const WEEKDAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Mirrors recurringScheduleSchema in packages/models. */
export function describeSchedule(schedule: unknown): string {
  if (!schedule || typeof schedule !== "object") return "—";
  const s = schedule as { type?: string; intervalDays?: number; dayOfMonth?: number; weekdays?: number[] };
  if (s.type === "interval_days") {
    if (s.intervalDays === 1) return "Every day";
    if (s.intervalDays === 7) return "Every week";
    return `Every ${s.intervalDays} days`;
  }
  if (s.type === "monthly_nth") return `Monthly on day ${s.dayOfMonth}`;
  if (s.type === "weekly") return `Weekly on ${(s.weekdays ?? []).map((d) => WEEKDAYS[d]).join(", ")}`;
  return "Custom";
}

export { sentence };
