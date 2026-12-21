# Public REST API (v1)

A read-only JSON API over the same OAuth 2.1 grant as the [MCP server](./mcp-server-plan.md), plus webhooks. The
machine-readable contract is the **OpenAPI 3.1** document at `GET /api/v1/openapi.json` (public, cached 5 minutes).
It is generated from the same Zod schemas that validate requests, and the contract tests check every response
against it, so it cannot drift from the code. Generate clients from it.

Base URL: `https://<api host>/api/v1`. The REST API is mounted with MCP, so `MCP_ENABLED=false` switches off both.

## Auth and scopes

OAuth 2.1 authorization code + PKCE, dynamic client registration and refresh tokens, exactly as for `/mcp`
(discovery: `/.well-known/oauth-authorization-server`). Send `Authorization: Bearer <access token>`.

| Scope | Grants |
|---|---|
| `tabs:read` | `/me`, `/tabs`, `/tabs/{id}`, `/tabs/{id}/ledger`, tab entries in `/changes` |
| `expenses:read` | `/expenses/*`, `/settlements/{id}`, expense and settlement entries in `/changes` |
| `webhooks:manage` | `/webhooks/*` |
| `tab:read` | Legacy read scope. Implies `tabs:read` and `expenses:read` (not `webhooks:manage`), so existing MCP clients keep reading. |

A token only ever sees tabs its user belongs to. A tab, expense or settlement the user cannot see is `404`, never
`403`, so ids cannot be probed. Consent and account status are re-checked on every request: revoking the app in
Tab stops the token and its webhooks at once.

## Conventions

- **Money** is a decimal string in the entity's currency, with an ISO 4217 `currency` next to it: `"1210.00"`,
  `"INR"`. Never floats. Balances are signed: positive means the caller is owed.
- **Dates** are `YYYY-MM-DD` calendar days in the user's timezone. **Timestamps** are RFC 3339 UTC.
- **IDs** are opaque strings, never reused. **`version`** on every expense and settlement changes on every edit.
- **Names** are returned live and are never part of webhook payloads. Do not store them.
- **Pagination**: `limit` (default 50, max 200) and an opaque `cursor`; responses carry `nextCursor` (`null` at the end).
- **Caching**: GET responses carry a weak `ETag`; send `If-None-Match` to get `304`. Responses are `private`.
- **Request IDs**: every response has `X-Request-Id`. Send your own (`[A-Za-z0-9._-]{8,128}`) to correlate.
  Quote it in support requests. Bearer tokens and webhook secrets are never logged.

## Rate limits

`API_RATE_LIMIT_PER_MIN` (default **600**) requests per minute per user and OAuth client, fixed 60 s window. That
leaves room for a burst of about 30 parallel detail reads. Every response carries
`RateLimit-Policy: "default";q=600;w=60` and `RateLimit: "default";r=<remaining>;t=<seconds to reset>`.
Over the limit you get `429` with `Retry-After` (seconds). Prefer `POST /expenses:batchGet` (50 ids) to many detail reads.

## Errors

```json
{ "error": { "code": "not_found", "message": "No such tab.", "requestId": "req_AbC123…" } }
```

| Status | `code` | Meaning |
|---|---|---|
| 400 | `invalid_request` | Bad parameter or body; `details.issues` lists them. |
| 400 | `invalid_cursor` | Cursor is malformed or belongs to another endpoint. |
| 401 | `unauthorized` | Missing, invalid or revoked token. Has `WWW-Authenticate: Bearer …`. |
| 403 | `insufficient_scope` | Token lacks the scope; `details.requiredScopes`. `WWW-Authenticate` names it. |
| 403 | `forbidden` | Account is blocked. |
| 404 | `not_found` | No such thing, or not yours. Unknown paths too. |
| 413 | `payload_too_large` | Request body over 64 KB. |
| 410 | `cursor_expired` | A `/changes` cursor is older than the retention window; re-sync. |
| 429 | `rate_limited` | See above. |
| 500 | `internal_error` | Quote `requestId`. |

## Endpoints

| | | Scope |
|---|---|---|
| `GET /me` | Caller's id, name, default currency, timezone | `tabs:read` |
| `GET /tabs?includeDirect&archived&limit&cursor` | Tabs with balance; direct (1:1) tabs only with `includeDirect=true` | `tabs:read` |
| `GET /tabs/{tabId}` | One tab with members and per-member balances | `tabs:read` |
| `GET /tabs/{tabId}/ledger?from&to&limit&cursor` | Expenses and settlements, newest first | `tabs:read` |
| `GET /expenses/{id}` | Full expense: `shares`, `payers`, `createdAt`, `updatedAt`, `createdBy` | `expenses:read` |
| `POST /expenses:batchGet` | `{ "ids": [≤50] }` → `{ items, missing }` | `expenses:read` |
| `GET /settlements/{id}` | One settlement | `expenses:read` |
| `GET /changes?cursor&limit` | Change feed (below) | `tabs:read` (+ `expenses:read` for entries) |
| `PUT/GET/DELETE /webhooks/subscription` | One subscription per user and OAuth client | `webhooks:manage` |
| `POST /webhooks/subscription/rotate-secret` | New signing secret | `webhooks:manage` |
| `GET /webhooks/deliveries` | Recent deliveries | `webhooks:manage` |

Ledger notes: `balance` is the caller's balance **now**. With `from`, `balanceAsOf` is the balance before that
date, so `balanceAsOf.amount` plus the effect of every item dated `from` or later equals `balance`; `to` only trims
`items`. Items are `deleted: false` (deletions are in the change feed). Reserved fields (`category`, `notes`,
`receipt`) are `null` until Tab has them.

## Sync recipe

1. **Backfill.** `GET /tabs?includeDirect=true`, then for each tab page `GET /tabs/{id}/ledger` until
   `nextCursor` is `null`. Keep the **first page's** `changesCursor`: it is the feed position read *before* the
   snapshot, so anything edited while you were paging is delivered again (apply changes idempotently by `id`/`version`).
2. **Follow.** `GET /changes?cursor=<changesCursor>` until `hasMore` is `false`; store `nextCursor`. Each item is
   `{ kind: expense|settlement|tab, op: created|updated|deleted, id, tabId, version, occurredAt }`. For
   `created`/`updated`, fetch the entity (batch the ids); for `deleted`, drop it. `tab` + `deleted` also means the user
   lost access to the tab: drop everything under `tabId`. Without a cursor, `/changes` returns no items and a baseline
   `nextCursor`.
3. **Wake up.** Register a webhook so you do not have to poll tightly. It is only a signal; the feed is the source of
   truth. Keep a slow timer as a safety net.
4. **Recover.** `410 cursor_expired` (or a balance that no longer matches `balance`): start again from step 1.

The feed keeps entries for `CHANGE_LOG_RETENTION_DAYS` (default 90; keep it at 30 or more).

## Webhooks

`PUT /webhooks/subscription` with `{ "url": "https://…", "events": ["expense.updated", …] }` (`events` optional =
all of `expense|settlement|tab` × `created|updated|deleted`). The first call returns the signing `secret` once;
`rotate-secret` returns a new one. URL rules, ownership proof, retries (exponential backoff for 24 h) and the
delivery log are in [webhooks.md](./webhooks.md#v1-rest-api-webhooks).

Payload: `{ "id", "type", "createdAt", "data": { "tabId", "entityId", "version" } }`. No personal data.
Header `Tab-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`. Verify with the raw body, in constant
time, and reject timestamps more than 5 minutes off:

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

export function verify(secret: string, header: string, rawBody: string, nowSec = Math.floor(Date.now() / 1000)) {
  const p = Object.fromEntries(header.split(",").map((s) => s.split("=") as [string, string]));
  if (Math.abs(nowSec - Number(p.t)) > 300) return false;
  const want = createHmac("sha256", secret).update(`${p.t}.${rawBody}`).digest("hex");
  const got = Buffer.from(p.v1 ?? "", "hex");
  return got.length === 32 && timingSafeEqual(got, Buffer.from(want, "hex"));
}
```

## Migration from the MCP tools (for Munzer)

The MCP tools stay and call the same service layer; migrate when convenient.

| MCP tool | REST | Differences |
|---|---|---|
| `list_tabs {includeDirect:true}` | `GET /tabs?includeDirect=true` | Paged (`limit`, `nextCursor`). Adds `kind`, `memberCount`, `lastActivity`, `archived`. |
| `get_tab_ledger {tabId, from, limit, cursor}` | `GET /tabs/{tabId}/ledger?from&limit&cursor` | Adds `to`, `balanceAsOf`, `changesCursor`, `currency` and `deleted:false` on items. Not-a-member is `404`. |
| `get_changes {cursor}` | `GET /changes?cursor` | Entries are flat `{kind, op, id, tabId, version, occurredAt}`: no embedded `item`, fetch via `batchGet`/ledger. Adds `op` and `tab` kind. |
| `get_expense_breakdown {expenseId}` | `GET /expenses/{id}` (or `POST /expenses:batchGet`) | Returns `shares`, `payers`, `createdAt`, `updatedAt`, `createdBy`. Missing or foreign ids are `404` / in `missing`. |

Other differences: errors are `{error:{code,message,requestId}}` with real HTTP statuses (MCP uses `isError`);
scopes are finer (`tab:read` still works); the v1 webhook sends one signed event per entity instead of a
`tab.changed` ping. The legacy `/webhooks/*` endpoints and pings are unchanged, so Munzer can switch per piece. The
MCP `get_changes` output also gained additive `op` and `occurredAt` fields.
