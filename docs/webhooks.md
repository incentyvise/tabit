# Webhooks

Tab can ping a URL when something changes in a tab an OAuth app can see. A ping says only **"tab X changed"**: it carries no ledger data. The receiver then calls the MCP tool `get_changes` (see [sync-api.md](./sync-api.md)) to read what changed.

Any OAuth client holding the `tab:read` scope can register one URL per user. Nothing here is specific to one app.

## Endpoints

All on the API origin (for example `https://api.tabit.in`). Send the OAuth access token as `Authorization: Bearer <token>`; the token needs `tab:read`. Consent is re-checked on every request, so a disconnected app gets `401` straight away. They are rate limited per user (`WEBHOOK_API_RATE_LIMIT_PER_MIN`, default 30 a minute; `429` with `Retry-After`).

There is no extra field in `/.well-known/oauth-protected-resource/mcp` (Better Auth owns that document), so the path is documented here: `PUT /webhooks/subscription`.

| Request | Result |
| --- | --- |
| `PUT /webhooks/subscription` body `{ "url": "https://…" }` | Creates or updates the subscription for this app and user. Idempotent. `201` on create, `200` on update: `{ "id", "url", "secret", "createdAt" }`. `secret` is returned **only when created** (or by rotate). Saving also re-enables a disabled subscription. |
| `GET /webhooks/subscription` | `200` `{ "id", "url", "status": "active" \| "failing" \| "disabled", "lastSuccessAt", "failureCount" }`. Never the secret. `404` when none. |
| `POST /webhooks/subscription/rotate-secret` | `200` `{ "id", "secret" }`. The old secret stops working at once. |
| `POST /webhooks/subscription/test` | Sends a `ping` now. `200` `{ "delivered": boolean, "statusCode": number \| null, "error": string \| null, "durationMs": number }`. |
| `DELETE /webhooks/subscription` | `204`. |

Errors are `{ "error": "<code>", "message": "<text>" }` with `400` (bad input or URL), `401` (token invalid or app disconnected), `403` (suspended account, or app disabled), `404`, `429`.

## URL rules

- `https` only. Plain `http` is accepted only outside production, and only for `localhost`, `*.localhost`, `127.0.0.1` and `[::1]`.
- No credentials in the URL, and no IP addresses: use a domain name.
- The host must equal, or be a subdomain of, a host in one of the app's registered redirect URIs or its registered client `uri`. Anything else is refused with a message saying so.
- **Ownership proof.** Client metadata is self-declared, so a host match is not enough. On every `PUT`, Tab first sends a signed `verification` event to the URL: `{ "id", "type": "verification", "challenge": "…", "occurredAt" }`. Answer with `2xx` and a JSON body `{ "challenge": "<the same value>" }` within 5 seconds, or the `PUT` fails with `400` and nothing is stored. The request is signed like any other event (with the new secret on create, the current one on update).
- At **delivery time** Tab resolves DNS itself and refuses loopback, private (RFC 1918), link-local (including the cloud metadata address `169.254.169.254`), carrier-grade NAT (`100.64.0.0/10`), multicast, reserved and documentation ranges, for IPv4 and IPv6 (including IPv4-mapped and NAT64 forms). If any resolved address is forbidden, nothing is sent. The connection goes to the address that was checked (no second lookup); TLS still verifies the hostname.
- Redirects are **not** followed (a `3xx` counts as a failure). The request times out after 5 seconds, and at most 64 KB of the response is read.

## Events

```json
{ "id": "evt_…", "type": "tab.changed", "tabId": "…", "cursor": "184243", "occurredAt": "2026-12-21T09:15:00Z" }
```

`cursor` is advisory (the settled position of the feed when the ping was built). Don't save it as your sync position; call `get_changes` with the cursor you got from `get_changes`. A `ping` (from `/test`) has `"type": "ping"` and no `tabId`.

Headers:

| Header | Meaning |
| --- | --- |
| `Tab-Event-Id` | Same as `id` in the body. Stable across retries: use it to de-duplicate. |
| `Tab-Delivery-Id` | One delivery record. |
| `Tab-Signature` | `t=<unix seconds>,v1=<hex HMAC-SHA256>` |
| `Content-Type` | `application/json` |

Pings are **coalesced**: changes to the same tab within about 2 seconds produce one ping, so ten quick edits do not make ten requests. Pings are sent only for tabs the user is currently in. Someone who is removed from a tab (or whose tab is deleted) gets a ping only for changes up to their own removal, never for later ones. Joins and removals ping straight away. Nothing is sent after the user disconnects the app.

## Verifying the signature

The signature is the hex HMAC-SHA256, keyed with the subscription secret, of `"<t>.<raw request body>"`. Use the raw bytes you received, not re-serialised JSON. Compare in constant time and reject timestamps more than 5 minutes (300 seconds) away from your clock.

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

export function verify(secret: string, header: string, rawBody: string, nowSec = Math.floor(Date.now() / 1000)) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1 || Math.abs(nowSec - t) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  const given = Buffer.from(parts.v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
```

Test vector (covered by `packages/services/src/webhook-sign.test.ts`):

```
secret: whsec_test_secret_0123456789
t:      1766308500
body:   {"id":"evt_01HZX","type":"tab.changed","tabId":"tab_abc123","cursor":"184243","occurredAt":"2026-12-21T09:15:00Z"}
header: Tab-Signature: t=1766308500,v1=5e543e424af2224888c33e97bb715e3314a162d7e2768136f398a36c924021fb
```

## Responses and retries

| Your response | What Tab does |
| --- | --- |
| any `2xx` | Success. |
| `410 Gone` | Deletes the subscription. No retry. |
| anything else (other status, timeout, connection error, redirect) | Retries with exponential backoff, 8 attempts over about 24 hours (waits of roughly 11 min, 23 min, 45 min, 1.5 h, 3 h, 6 h, 12 h). After the last attempt it counts as one failure (`failureCount`). |

After 3 days of continuous failure the subscription is disabled (`status: "disabled"`, with a reason in the admin console). The next successful `PUT /webhooks/subscription` re-enables it. A success resets the failure count.

Reply quickly (`200`) and do the work afterwards: call `get_changes` with your last cursor. Webhooks are a hint, not a delivery guarantee; keep polling `get_changes` occasionally.

## Lifecycle

The subscription (and any queued pings) is removed when the user disconnects the app, an admin revokes it, consent is revoked or the client is disabled, or the user is deleted. Pings are not sent for banned users. A sweeper re-queues pings for any change that was committed but not announced (for example after a crash).

## Operations

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEBHOOK_SECRET_ENCRYPTION_KEY` | none | Encrypts signing secrets at rest (AES-256-GCM). **Required in production**, identical for api and workers. Outside production a key derived from `BETTER_AUTH_SECRET` is used if unset. Changing it makes stored secrets unreadable: those subscriptions are disabled (reason shown in the admin view) and subscribers must rotate their secret, which re-enables them. Unset outside production, startup logs a `webhook.key.dev_fallback` warning. |
| `CHANGE_LOG_RETENTION_DAYS` | 90 | Age at which change-feed rows are pruned (daily). |
| `WEBHOOK_DELIVERY_RETENTION_DAYS` | 14 | Age at which delivery debug rows are pruned. |
| `WEBHOOK_API_RATE_LIMIT_PER_MIN` | 30 | Per-user limit on `/webhooks/*`. |

Workers run the fan-out and delivery queues (`webhook-fanout`, `webhook-delivery` in Redis), the 10-second sweeper and the daily prune. Logs carry `event: webhook.delivery` with `eventId`, `subscriptionId`, `status` and `durationMs`; URLs are logged without query strings and secrets are never logged.

## v1 (REST API) webhooks

Subscriptions made through `/api/v1/webhooks/subscription` use the per-entity format below instead of the coalesced `tab.changed` ping. A subscription is one or the other. A v1 `PUT` converts a legacy subscription; a legacy `PUT` on a v1 subscription is refused with `409` (`DELETE` it first). Managing it needs `webhooks:manage`; `tab:read` is not enough. Registration, URL rules, ownership proof, signing, retries, consent re-checks and the audience rules above all apply unchanged.

`PUT /api/v1/webhooks/subscription` takes `{ "url": "https://…", "events": ["expense.created", …] }`. `events` is optional (omit for all) and must be a non-empty list of known types, otherwise `400` lists the valid ones.

### Event types

`expense.created`, `expense.updated`, `expense.deleted`, `settlement.created`, `settlement.updated`, `settlement.deleted`, `tab.created`, `tab.updated`, `tab.deleted`.

`tab.created` means the tab appeared for the user (they joined). `tab.deleted` covers the tab being deleted or the user losing access. An expense or settlement that stops involving the user is reported as `deleted`, the same as `/api/v1/changes`.

### Payload

One POST per changed entity, with no names, amounts or other personal data. Fetch details with the REST API.

```json
{
  "id": "evt_3f9a1c0b7d2e4a6f8b1c5d9e",
  "type": "expense.updated",
  "createdAt": "2026-12-21T09:15:01.000Z",
  "data": { "tabId": "…", "entityId": "…", "version": "9f2c4e1a7b3d5f60" }
}
```

`version` is the same value the ledger and detail endpoints return, and `null` for `deleted`. `id` is deterministic: it is the same on every retry and never reused for another change, so de-duplicate on it. Headers: `Tab-Event-Id` (= `id`), `Tab-Delivery-Id`, `Tab-Signature` (`t=<unix>,v1=<hex hmac-sha256 of "t.body">`, see above).

Changes to the same tab within about 2 seconds are sent together, one request per event, in feed order. If any request fails the whole batch is retried with exponential backoff (8 attempts over about 24 hours), so a receiver may see an event it already acknowledged: de-duplicate by `id`. Events are filtered by `events` after the feed is read, so unsubscribed types are skipped, not queued.

### Delivery log

`GET /api/v1/webhooks/deliveries?limit=&cursor=` lists recent deliveries, newest first: `{ items: [{ id, eventId, tabId, status, attempts, lastStatusCode, lastError, createdAt }], nextCursor }`. A delivery is one queued send, which can carry several events. Rows are kept for `WEBHOOK_DELIVERY_RETENTION_DAYS` (default 14).

Migration: `packages/db/drizzle/0028_webhook_v1_format.sql` adds `webhook_subscription.format` (`legacy` | `v1`) and `events`.
