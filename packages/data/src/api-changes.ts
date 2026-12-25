import type { ChangeEntry } from "./ledger-sync.js";
import { versionHash } from "./ledger-calc.js";

/** One entry of the REST change feed (`GET /api/v1/changes`) and the source of webhook events. */
export type ApiChange = {
  kind: "expense" | "settlement" | "tab";
  op: "created" | "updated" | "deleted";
  id: string;
  tabId: string;
  /** Content version of the entity as the caller sees it; null for tombstones. */
  version: string | null;
  occurredAt: string;
  /** Position in the feed. Internal: used to build stable event ids. */
  seq: string;
};

/**
 * Version of a tab as far as sync cares: what the change feed can announce
 * (currency, kind and archived). Tabs that aren't archived keep the version
 * they had before archiving existed.
 */
export function tabVersion(item: { currency: string; kind: string; archived?: boolean }): string {
  return versionHash(["tab", item.currency, item.kind, ...(item.archived ? ["archived"] : [])]);
}

/**
 * Maps `ledgerSync.getChanges` entries to the REST feed: expense, settlement
 * and tab entities with created/updated/deleted. A membership join is a tab
 * appearing for the caller, a leave is the tab disappearing; entries about the
 * same tab are merged (a join followed by an edit is still a creation).
 */
export function toApiChanges(entries: readonly ChangeEntry[]): ApiChange[] {
  const out: ApiChange[] = [];
  const tabIndex = new Map<string, number>();
  for (const e of entries) {
    if (e.entityType === "expense" || e.entityType === "settlement") {
      const item = e.item && "version" in e.item ? e.item : undefined;
      out.push({
        kind: e.entityType,
        op: e.op,
        id: e.entityId,
        tabId: e.tabId,
        version: e.op === "deleted" ? null : (item?.version ?? null),
        occurredAt: e.occurredAt,
        seq: e.seq,
      });
      continue;
    }
    // tab, membership
    const item = e.item && "currency" in e.item ? e.item : undefined;
    const next: ApiChange = {
      kind: "tab",
      op: e.op,
      id: e.tabId,
      tabId: e.tabId,
      version: e.op === "deleted" ? null : item ? tabVersion(item) : null,
      occurredAt: e.occurredAt,
      seq: e.seq,
    };
    const at = tabIndex.get(e.tabId);
    if (at === undefined) {
      tabIndex.set(e.tabId, out.length);
      out.push(next);
    } else {
      const prev = out[at]!;
      out[at] = {
        ...next,
        op: next.op !== "deleted" && prev.op === "created" ? "created" : next.op,
        version: next.op === "deleted" ? null : (next.version ?? prev.version),
      };
    }
  }
  return out;
}
