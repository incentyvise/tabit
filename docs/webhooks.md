# Webhooks

Tab sends a signed HTTP POST to your URL for each change to an expense, settlement or tab an OAuth app can see. Events carry ids and a version only, never names or amounts: fetch details with the REST API ([api.md](./api.md)).

Any OAuth client holding the `webhooks:manage` scope can register one URL per user. Nothing here is specific to one app.

## Endpoints

All under `/api/v1` on the API origin (for example `https://api.tabit.in`). Send the OAuth access token as `Authorization: Bearer <token>`. Consent is re-checked on every request, so a disconnected app gets `401` straight away. Requests share the API rate limit (see [api.md](./api.md)).

| Request | Result |
| --- | --- |
| `PUT /webhooks/subscription` body `{ "url": "https://…", "events": ["expense.created", …] }` | Creates or updates the subscription for this app and user. Idempotent. `201` on create, `200` on update. The secret is returned **only when created** (or by rotate). Saving also re-enables a disabled subscription. `events` is optional (omit for all) and must be a non-empty list of known types, otherwise `400` lists the valid ones. |
| `GET /webhooks/subscription` | The subscription and its status (`active`, `failing`, `disabled`). Never the secret. `404` when none. |
| `POST /webhooks/subscription/rotate-secret` | New secret. The old one stops working at once. |
| `DELETE /webhooks/subscription` | `204`. |
| `GET /webhooks/deliveries?limit=&cursor=` | Recent deliveries, newest first: `{ items: [{ id, eventId, tabId, status, attempts, lastStatusCode, lastError, createdAt }], nextCursor }`. A delivery is one queued send, which can carry several events. |

Errors are `{ "error": { "code", "message", "requestId" } }`.

## URL rules

- `https` only. Plain `http` is accepted only outside production, and only for `localhost`, `*.localhost`, `127.0.0.1` and `[::1]`.
- No credentials in the URL, and no IP addresses: use a domain name.
- The host must equal, or be a subdomain of, a host in one of the app's registered redirect URIs or its registered client `uri`. Anything else is refused with a message saying so.
- **Ownership proof.** Client metadata is self-declared, so a host match is not enough. On every `PUT`, Tab first sends a signed `verification` event to the URL: `{ "id", "type": "verification", "challenge": "…", "occurredAt" }`. Answer with `2xx` and a JSON body `{ "challenge": "<the same value>" }` within 5 seconds, or the `PUT` fails with `400` and nothing is stored. The request is signed like any other event (with the new secret on create, the current one on update).
- At **delivery time** Tab resolves DNS itself and refuses loopback, private (RFC 1918), link-local (including the cloud metadata address `169.254.169.254`), carrier-grade NAT (`100.64.0.0/10`), multicast, reserved and documentation ranges, for IPv4 and IPv6 (including IPv4-mapped and NAT64 forms). If any resolved address is forbidden, nothing is sent. The connection goes to the address that was checked (no second lookup); TLS still verifies the hostname.
- Redirects are **not** followed (a `3xx` counts as a failure). The request times out after 5 seconds, and at most 64 KB of the response is read.

## Events

Types: `expense.created`, `expense.updated`, `expense.deleted`, `settlement.created`, `settlement.updated`, `settlement.deleted`, `tab.created`, `tab.updated`, `tab.deleted`.

`tab.created` means the tab appeared for the user (they joined). `tab.deleted` covers the tab being deleted or the user losing access. An expense or settlement that stops involving the user is reported as `deleted`, the same as `/api/v1/changes`.

One POST per changed entity:

```json
{
  "id": "evt_3f9a1c0b7d2e4a6f8b1c5d9e",
  "type": "expense.updated",
  "createdAt": "2026-12-21T09:15:01.000Z",
  "data": { "tabId": "…", "entityId": "…", "version": "9f2c4e1a7b3d5f60" }
}
```

`version` is the same value the ledger and detail endpoints return, and `null` for `deleted`. `id` is deterministic: it is the same on every retry and never reused for another change, so de-duplicate on it.

Headers:

| Header | Meaning |
| --- | --- |
| `Tab-Event-Id` | Same as `id` in the body. |
| `Tab-Delivery-Id` | One delivery record. |
| `Tab-Signature` | `t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">` |
| `Content-Type` | `application/json` |

Changes to the same tab within about 2 seconds are sent together, one request per event, in feed order. If any request fails the whole batch is retried, so a receiver may see an event it already acknowledged. Events are filtered by `events` after the feed is read, so unsubscribed types are skipped, not queued. Events are sent only for tabs the user is currently in; someone removed from a tab gets events only up to their own removal. Nothing is sent after the user disconnects the app.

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
body:   {"id":"evt_3f9a1c0b7d2e4a6f8b1c5d9e","type":"expense.updated","createdAt":"2026-12-21T09:15:01.000Z","data":{"tabId":"tab_abc123","entityId":"exp_9","version":"9f2c4e1a7b3d5f60"}}
header: Tab-Signature: t=1766308500,v1=f45fbc6537b52633dba280509c615a6e8acf50dbbde80a7020fb20588ac87fb3
```

## Responses and retries

| Your response | What Tab does |
| --- | --- |
| any `2xx` | Success. |
| `410 Gone` | Deletes the subscription. No retry. |
| anything else (other status, timeout, connection error, redirect) | Retries with exponential backoff, 8 attempts over about 24 hours (waits of roughly 11 min, 23 min, 45 min, 1.5 h, 3 h, 6 h, 12 h). After the last attempt it counts as one failure (`failureCount`). |

After 3 days of continuous failure the subscription is disabled (`status: "disabled"`, with a reason in the admin console). The next successful `PUT /webhooks/subscription` re-enables it. A success resets the failure count.

Reply quickly (`200`) and do the work afterwards. Webhooks are a hint, not a delivery guarantee: keep polling `GET /changes` occasionally.

## Lifecycle

The subscription (and any queued deliveries) is removed when the user disconnects the app, an admin revokes it, consent is revoked or the client is disabled, or the user is deleted. Nothing is sent for banned users. A sweeper re-queues deliveries for any change that was committed but not announced (for example after a crash).

## Operations

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEBHOOK_SECRET_ENCRYPTION_KEY` | none | Encrypts signing secrets at rest (AES-256-GCM). **Required in production**, identical across api instances. Outside production a key derived from `BETTER_AUTH_SECRET` is used if unset. Changing it makes stored secrets unreadable: those subscriptions are disabled (reason shown in the admin view) and subscribers must rotate their secret, which re-enables them. Unset outside production, startup logs a `webhook.key.dev_fallback` warning. |
| `CHANGE_LOG_RETENTION_DAYS` | 90 | Age at which change-feed rows are pruned (daily). |
| `WEBHOOK_DELIVERY_RETENTION_DAYS` | 14 | Age at which delivery debug rows are pruned. |

The api's background jobs run the fan-out and delivery queues (`webhook-fanout`, `webhook-delivery`, stored in Postgres in the `bullmq` schema), the 10-second sweeper and the daily prune. Logs carry `event: webhook.delivery` with `eventId`, `subscriptionId`, `status` and `durationMs`; URLs are logged without query strings and secrets are never logged.
