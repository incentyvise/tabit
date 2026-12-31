import { apps } from "./apps.js";
import { checks } from "./checks.js";
import { growth } from "./growth.js";
import { invites } from "./invites.js";
import { ledger } from "./ledger.js";
import { log } from "./log.js";
import { ops } from "./ops.js";
import { recurring } from "./recurring.js";
import { search } from "./search.js";
import { tabs } from "./tabs.js";
import { users } from "./users.js";

/**
 * Queries behind the admin console. People's tabs, expenses and payments are
 * only ever read here; the few writes are about accounts, apps and webhooks.
 */
export const admin = {
  apps,
  checks,
  growth,
  invites,
  ledger,
  log,
  ops,
  recurring,
  search,
  tabs,
  users,
  recordAiUsage: ops.recordAiUsage,
};

export type { AdminAppListItem, AdminWebhookListItem, WebhookState } from "./apps.js";
export type { CheckFinding, CheckResult } from "./checks.js";
export type { PeriodValue, VolumeRow } from "./growth.js";
export type { AdminInviteRow } from "./invites.js";
export type { AdminAuditRow, AdminBalance, AdminExpenseListItem, AdminSettlementListItem } from "./ledger.js";
export type { AdminActionRow } from "./log.js";
export type { AdminAiCall, AiOutcome } from "./ops.js";
export type { AdminRecurringRule } from "./recurring.js";
export type { AdminSearchHit } from "./search.js";
export type { Paged, SortDir } from "./sql.js";
export type { AdminTabListItem } from "./tabs.js";
export type { AdminUserListItem, UserFilter } from "./users.js";
