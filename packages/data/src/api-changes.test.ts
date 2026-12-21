import { describe, expect, it } from "vitest";
import { toApiChanges } from "./api-changes.js";
import type { ChangeEntry } from "./ledger-sync.js";

const row = (over: Partial<ChangeEntry>): ChangeEntry =>
  ({ seq: "1", tabId: "t1", entityType: "tab", entityId: "t1", state: "present", op: "updated", occurredAt: "2026-12-21T00:00:00.000Z", ...over }) as ChangeEntry;

describe("toApiChanges", () => {
  it("never gives a tombstone a version, even when an earlier entry for the tab had one", () => {
    const out = toApiChanges([
      row({ seq: "1", op: "updated", item: { currency: "INR", kind: "group" } }),
      row({ seq: "2", entityType: "membership", state: "left", op: "deleted" }),
    ]);
    expect(out).toEqual([expect.objectContaining({ kind: "tab", op: "deleted", version: null, seq: "2" })]);
  });

  it("keeps a join followed by an edit as a creation, with the latest version", () => {
    const out = toApiChanges([
      row({ seq: "1", entityType: "membership", state: "joined", op: "created", item: { currency: "INR", kind: "group" } }),
      row({ seq: "2", op: "updated", item: { currency: "INR", kind: "group" } }),
    ]);
    expect(out).toEqual([expect.objectContaining({ op: "created", version: expect.any(String) })]);
  });
});
