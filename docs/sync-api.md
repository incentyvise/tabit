# Sync API: change feed, ledger reads and webhooks

> A versioned REST equivalent of these tools now exists: see [api.md](./api.md). The MCP tools remain supported. `get_changes` entries additionally carry `op` (`created` | `updated` | `deleted`) and `occurredAt`.

For OAuth clients that mirror part of a person's ledger (budgeting apps and the like). Everything here is
generic: any OAuth client holding the `tab:read` scope can use it. No write access is involved.

| Piece | Where | Scope |
|---|---|---|
| `get_tab_ledger`, `get_changes`, `get_expense_breakdown` | MCP tools on `POST /mcp` (`packages/mcp/src/tools/sync.ts`) | `tab:read` |
| `list_tabs` additions | MCP tool (`packages/mcp/src/tools/read.ts`) | `tab:read` |
| Webhook subscription and "tab changed" pings | `/webhooks/subscription*` on the API, see [webhooks.md](./webhooks.md) | `tab:read` |
| Change feed | `change_log` table, written in the same transaction as every mutation | n/a |

Typical client loop:

1. `list_tabs` (with `includeDirect: true`) to find tabs.
2. `get_tab_ledger` per tab you mirror. Keep its `balance`, `items`, and the **first page's** `cursor`.
3. `PUT /webhooks/subscription` once. Tab then sends `tab.changed` pings.
4. On a ping (and on a slow timer as a safety net) call `get_changes` with your cursor until `hasMore` is
   `false`, apply the entries, store `nextCursor`.
5. On `cursor_expired`, or when a stored balance disagrees with `balances`, re-read with `get_tab_ledger`.

All reads re-check consent on every request, so disconnecting the app in Tab stops them immediately.

## Conventions

- Money is a **decimal string in the tab's currency**, using that currency's minor unit (`"50.00"`, `"50"` for
  JPY). `balance` is the caller's signed net in that tab: **positive means they are owed**. A settlement
  between two other people never changes it.
- Dates are `YYYY-MM-DD` calendar days in the viewer's timezone (their Tab profile timezone, UTC if unset).
  Expenses use `expenseDate`, settlements use `settlementDate`.
- Results are returned as `structuredContent` and also as the JSON text of the first content block.
- Errors have `isError: true` and `structuredContent: { "error": { "code", "message" } }`. Codes:
  `not_found`, `forbidden`, `cursor_expired`, `invalid_cursor`.
- Names appear in responses **for display in transit only**. Do not store them: look them up live.
  The caller is always `"You"` with `isMe: true`.
- Cursors and page cursors are opaque strings. Do not parse or compare them.

### Who is "involved"

A person is involved in an expense when they are its payer or have a split greater than zero, and in a
settlement when they are its `from` or `to`. Placeholders that were merged into a member count as that
member. Tools only return items that involve the caller. Implemented once, in `shared/src/involvement.ts`
(`involvesUser`).

## `list_tabs`

Existing tool, additive changes. Each item now also has `id` (same as `tabId`), `kind` (`"group"` or
`"direct"`), `balance` (decimal string) and `isSettled`. The existing `yourNet` (number), `status` and
`everyoneSettled` are unchanged. New input `includeDirect: boolean` (default `false`) also lists 1:1 tabs, with
`kind: "direct"` and the friend's name as `name`.

## `get_tab_ledger`

Input: `{ tabId, from?: "YYYY-MM-DD", limit?: 1..500 (default 200), pageCursor?: string }`

```json
{
  "tab": { "id": "…", "name": "Goa trip", "kind": "group", "currency": "INR" },
  "balance": "50.00",
  "balanceAsOf": { "date": "2026-12-01", "amount": "-20.00" },
  "cursor": "184233",
  "items": [
    { "type": "expense", "id": "…", "version": "9f2c…", "date": "2026-12-12", "description": "Coffee",
      "total": "100.00", "paidBy": { "participantId": "…", "name": "You", "isMe": true },
      "myShare": "50.00", "splitType": "equal" },
    { "type": "settlement", "id": "…", "version": "41ab…", "date": "2026-12-14", "amount": "50.00",
      "from": { "participantId": "…", "name": "Gauri", "isMe": false },
      "to":   { "participantId": "…", "name": "You", "isMe": true } }
  ],
  "nextCursor": "…"
}
```

- `balance` is exactly what Tab shows for the caller (`getBalancesForTab`).
- `balanceAsOf` (only when `from` is given) is the same formula using only events dated **before** `from`.
- `items`: involved, non-deleted expenses and settlements dated on or after `from`, oldest first (date, then
  expenses before settlements, then id). `nextCursor` is present when there are more items: pass it back as
  `pageCursor` with the same `tabId` and `from`. Use the `cursor` of the **first** page for `get_changes`.
- `version` is a short hash of the fields that matter: date, description, total, payer, **my** share, split
  type (expenses); date, amount, parties (settlements). It changes when, and only when, one of them changes.
  Names and other people's shares are not part of it.
- `myShare` is `"0.00"` when the caller paid but has no split.
- `cursor` is read **before** the data, so anything that changes after it is delivered again by
  `get_changes`. Clients are idempotent, so that is safe.

## `get_changes`

Input: `{ cursor?: string, tabIds?: string[], limit?: 1..500 (default 200) }`

```json
{
  "changes": [
    { "seq": "184240", "tabId": "…", "entityType": "expense", "entityId": "…", "state": "present",
      "item": { "…same shape as a ledger item…" } },
    { "seq": "184241", "tabId": "…", "entityType": "settlement", "entityId": "…", "state": "deleted" },
    { "seq": "184242", "tabId": "…", "entityType": "expense", "entityId": "…", "state": "not_involved" },
    { "seq": "184243", "tabId": "…", "entityType": "membership", "entityId": "<your user id>", "state": "left" }
  ],
  "balances": { "<tabId>": "50.00" },
  "nextCursor": "184243",
  "hasMore": false
}
```

- No `cursor`: returns `{ changes: [], balances: {}, nextCursor: <now>, hasMore: false }`, to start from now.
- Only tabs the caller is **currently a member of**, plus `membership` entries about the caller (so a removed
  person learns they lost access).
- Several changes to one entity collapse into the latest, reported in its **current** state:
  - `present`: the entity exists and involves the caller. `item` is a ledger item.
  - `deleted`: it no longer exists (soft-deleted expense, deleted settlement, deleted tab).
  - `not_involved`: it exists but no longer involves the caller. Treat it like a deletion.
  - `joined` / `left` (`membership`): the caller joined or lost access to the tab. `entityId` is the
    caller's user id.
- `tab` entries: `state: "present"` with `item: { "currency", "kind" }` (the tab's currency changed; no names),
  or `state: "deleted"` when the tab was deleted.
- `balances`: the caller's current balance for every tab on the page, to check against the client's own.
- `nextCursor` never goes backwards. When `hasMore` is `false` it may point slightly *behind* the newest row
  (see "Cursor safety"). Keep calling while `hasMore` is `true`.
- `cursor_expired`: the cursor is older than the retention window (`CHANGE_LOG_RETENTION_DAYS`, default 90).
  Re-read the tab with `get_tab_ledger`.

### Cursor safety

Sequence numbers are assigned before a transaction commits, so a slow write can become visible after a newer
one. A cursor only advances past rows that are older than `CHANGE_FEED_SAFETY_SECONDS` (default 5) **and** older
than the oldest transaction still open in the database, so a long transaction holds the cursor back instead of
being skipped (this reads `pg_stat_activity`; the database role must be able to see other sessions' transaction
start). Only ordinary client sessions count (not autovacuum or backups), and sessions older than an hour are ignored so a leaked connection can't freeze the cursor. Rows inside the window are delivered twice, so always apply changes idempotently (upsert/delete by
`entityId`). When a page has more rows (`hasMore`), the cursor stops at the settled position, not the last row
returned.

### What produces change entries

Expense create, edit (including splits and payer), soft delete, restore, bulk import, recurring posting;
settlement create, edit, delete; placeholder merges (every expense and settlement that was re-attributed);
tab currency changes; membership joins and removals; tab deletion. Renames of a participant or tab change no
amount and produce nothing. Membership, and hard deletes the app does not perform itself (database cascades,
for example a deleted account), are recorded by database triggers in migration `0027`.

**Limits of cascade deletes.** A row removed by a cascade is recorded only if its tab still exists. When a whole
tab is deleted its feed rows go with it, so members get a tombstone instead (their next `get_changes` reports
`state: "deleted"` for the tab). Deleting a user removes that user's own history; other members see their
membership leave. Deleting expenses in bulk costs roughly 30 µs per row for the trigger (50,000 rows: 1.7 s
instead of 0.7 s).

## `get_expense_breakdown`

Input: `{ expenseId }`

```json
{
  "description": "Dinner", "date": "2026-12-12", "total": "90.00", "currency": "INR",
  "tab": { "id": "…", "name": "Goa trip" },
  "paidBy": { "name": "You", "isMe": true },
  "shares": [ { "name": "You", "isMe": true, "amount": "30.00" }, { "name": "Sam", "isMe": false, "amount": "60.00" } ]
}
```

One share per person (merged participants resolved and combined), summing to `total`. A deleted or unknown
expense, or one in a tab the caller is not in, returns `not_found`. A member whose tab holds an expense that
does not involve them gets `forbidden`.

## Webhooks

Joins, leaves and tab deletion ping immediately like any other change. Registration, signatures and retries are in [webhooks.md](./webhooks.md). Pings carry no ledger data:
`{ "id", "type": "tab.changed", "tabId", "cursor", "occurredAt" }`. Treat them as "call `get_changes` now".

## Operations

| Env | Default | Meaning |
|---|---|---|
| `CHANGE_LOG_RETENTION_DAYS` | `90` | Feed rows older than this are pruned daily by the worker. |
| `CHANGE_FEED_SAFETY_SECONDS` | `5` | Minimum age before a cursor advances past a row (clock margin on top of the open-transaction check). |
| `WEBHOOK_SECRET_ENCRYPTION_KEY` | none | Key for encrypting webhook secrets at rest (see webhooks.md). |

Retention: the daily prune logs how many rows it removed (`webhook.prune`). A `cursor_expired` error names the
retention window.

Webhook secrets are encrypted with `WEBHOOK_SECRET_ENCRYPTION_KEY`. If the key changes, the affected
subscriptions are disabled with the reason "Signing secret can't be decrypted" and an error log
(`webhook.secret.unreadable`); rotating the secret re-enables them. Without the variable outside production, the
api and workers log `webhook.key.dev_fallback` at startup.

Migration: `packages/db/drizzle/0027_change_feed_webhooks.sql` (tables `change_log`, `change_log_meta`,
`tab_tombstone`, `webhook_subscription`, `webhook_delivery`; triggers on `tab_member`, `expense`, `settlement`).

## Tests against a real database

The change-feed tests (triggers, cursors, open-transaction safety) need Postgres and are skipped by plain
`pnpm test`. Run them with a migrated database:

```sh
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/tabit_test pnpm test:db
```

`pnpm test:db` fails when `TEST_DATABASE_URL` is missing. There is no CI workflow in this repository, so run it
before changing writers, triggers or cursors.

## Running the end-to-end script

`apps/api/scripts/e2e-sync.ts` drives the real stack: dynamic client registration → email-code sign-in →
authorize → consent → token → `PUT /webhooks/subscription` → create a tab and an expense over MCP → receive
and verify the signed ping on a local receiver → `get_changes`, `get_tab_ledger`, `get_expense_breakdown` →
disconnect the app through the same RPC the PWA uses → confirm the token is rejected and nothing is sent.

You need Postgres (migrations applied) and Redis, plus the API and workers running against them, outside
production (loopback webhook URLs are allowed there):

```sh
# env shared by both processes (example)
export DATABASE_URL=postgres://postgres@127.0.0.1:5432/tabit REDIS_URL=redis://127.0.0.1:6379
export BETTER_AUTH_SECRET=dev_secret_min_32_characters_long NODE_ENV=development
export PWA_URL=http://localhost:3003 VITE_API_URL=http://localhost:3001 OTEL_SDK_DISABLED=true
export CHANGE_FEED_SAFETY_SECONDS=0   # optional: cursors advance to the newest settled row
pnpm db:migrate
(cd apps/api && PORT=3001 pnpm exec tsx src/index.ts) &
(cd apps/workers && PORT=3002 pnpm exec tsx src/index.ts) &

# then, with `psql` on the PATH:
cd apps/api && API_URL=http://localhost:3001 pnpm exec tsx scripts/e2e-sync.ts
```

The sign-in code is read from the `verification` table, so no email provider is needed. The script exits
non-zero if any check fails. It takes about 40 seconds (it waits 20 seconds to prove silence).

Database-backed tests for the change feed and ledger reads (`packages/data/src/change-feed.db.test.ts`) are
skipped unless `TEST_DATABASE_URL` points at a migrated database:

```sh
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/tabit pnpm --filter data test
```
