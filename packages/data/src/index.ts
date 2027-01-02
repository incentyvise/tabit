export { fxRate } from "./fx-rate.js";

export { searchDirectory, type SearchPerson, type SearchRepeating } from "./search.js";

export { recurringExpense } from "./recurring-expense.js";
export type { RecurringRuleRow, InsertRecurringRuleInput } from "./recurring-expense.js";

export { expense } from "./expense.js";
export type {
  CreateExpenseInput,
  UpdateExpenseInput,
  GetExpensesForTabOptions,
  GetExpensesForTabResult,
  Expense,
  ExpenseAuditLogEntry,
  ExpenseFilter,
  ExpensePersonRef,
  ExpenseReaction,
} from "./expense.js";

export { tab } from "./tab.js";
export type {
  TabWithBalance,
  TabPeople,
  TabWithMembers,
  FriendTab,
  Balance,
  SharedGroupTabListItem,
} from "./tab.js";

export {
  ensureMemberParticipantsForTab,
  getParticipantIdForTabUser,
  listActiveParticipantsForTab,
  getParticipantById,
  mergePlaceholderIntoMember,
  createPlaceholderParticipant,
  renamePlaceholderParticipant,
} from "./tab-participant.js";
export type { MergePlaceholderResult, TabParticipantRow } from "./tab-participant.js";

export { settlement } from "./settlement.js";
export type {
  RecordSettlementInput,
  UpdateSettlementInput,
  Settlement,
  SettlementAuditLogEntry,
} from "./settlement.js";

export { activity } from "./activity.js";
export type {
  ActivityItem,
  ActivityDirectOtherUser,
  GetActivityForUserOptions,
  GetActivityForUserResult,
} from "./activity.js";

export { user } from "./user.js";
export type { User } from "./user.js";

export { picture } from "./picture.js";

export { friend } from "./friend.js";
export type { FriendRequest, PendingFriend } from "./friend.js";

export { preference } from "./preference.js";

export { announcement } from "./announcement.js";
export type { AnnouncementCandidate, AnnouncementRow } from "./announcement.js";


export { push } from "./push.js";
export { tabInvite } from "./tab-invite.js";
export type {
  PendingTabInviteByToken,
  TabInviteRequestRow,
  TabInviteRequestWithDetails,
} from "./tab-invite.js";

// Backward compatibility - re-export as flat functions
import { expense } from "./expense.js";
import { tab } from "./tab.js";
import { settlement } from "./settlement.js";
import { activity } from "./activity.js";

export const getBalancesForTab = tab.getBalancesForTab;
export const getTabsForUser = tab.getTabsForUser;
export const getDirectTabsForUser = tab.getDirectTabsForUser;
export const getTabWithMembers = tab.getWithMembers;

export const getExpensesForTab = expense.getForTab;
export const getExpenseById = expense.getById;
export const getExpenseAuditLog = expense.getAuditLog;

export const getSettlementsForTab = settlement.getForTab;
export const getSettlementById = settlement.getById;
export const getSettlementAuditLog = settlement.getAuditLog;

export const getActivityForUser = activity.getForUser;

export { admin } from "./admin/index.js";
export type {
  AdminActionRow,
  AdminAiCall,
  AdminAppListItem,
  AdminAuditRow,
  AdminBalance,
  AdminExpenseListItem,
  AdminInviteRow,
  AdminRecurringRule,
  AdminSearchHit,
  AdminSettlementListItem,
  AdminTabListItem,
  AdminUserListItem,
  AdminWebhookListItem,
  AiOutcome,
  CheckFinding,
  CheckResult,
  Paged,
  PeriodValue,
  SortDir,
  UserFilter,
  VolumeRow,
  WebhookState,
} from "./admin/index.js";

export { oauthApp } from "./oauth-app.js";
export type { ConnectedApp, OAuthClientInfo } from "./oauth-app.js";
export { runWithWriteSource, currentWriteSource, writeSourceColumns } from "./write-source.js";
export type { WriteSource } from "./write-source.js";

export { userExport } from "./export.js";
export type { UserExportRows, TabExportRows, ExportPersonRow } from "./export.js";

export {
  changeTransaction,
  recordChanges,
  onChangesCommitted,
  getHeadSeq,
  getPrunedThroughSeq,
  listChangesForUser,
  listChangesAfter,
  getFannedOutSeq,
  setFannedOutSeq,
  pruneChangeLog,
  announceTabChanged,
  changeLogRetentionDays,
  DEFAULT_CHANGE_LOG_RETENTION_DAYS,
} from "./change-log.js";
export type {
  DbClient,
  ChangeRow,
  ChangeEntityType,
  ChangeOp,
  ChangesCommitted,
  RawChange,
} from "./change-log.js";

export {
  webhook,
  webhookStatus,
  webhookDeliveryRetentionDays,
  MEMBERSHIP_AUDIENCE_WINDOW_MS,
  type WebhookSubscriptionRow,
  type WebhookDeliveryRow,
  type WebhookStatus,
} from "./webhook.js";

export { ledgerSync, LedgerSyncError } from "./ledger-sync.js";
export type {
  TabLedger,
  ChangeEntry,
  ChangesPage,
  LedgerSyncErrorCode,
  TabSummary,
  TabDetail,
  ExpenseDetail,
  SettlementDetail,
} from "./ledger-sync.js";
export { itemBalanceDeltaCents } from "./ledger-calc.js";
export type { LedgerItem, PersonRef } from "./ledger-calc.js";
export { getSafeHeadSeq, changeFeedSafetySeconds } from "./change-log.js";
export { toApiChanges, tabVersion } from "./api-changes.js";
export type { ApiChange } from "./api-changes.js";

export { sequenzySync } from "./sequenzy-sync.js";
export type { SyncUserRow, SyncEventRow, SyncCutoff } from "./sequenzy-sync.js";
