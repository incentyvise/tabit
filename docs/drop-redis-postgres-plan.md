# Drop Redis: Postgres for queues, rate limits and realtime

Status: implemented on `t3/drop-redis-use-postgres` (one PR). Notes below record where the build differs from the plan.

## Goal

Run Tab It on PostgreSQL alone:

- **Queues:** BullMQ v6 with its PostgreSQL backend, in place of BullMQ v5 on Redis.
- **Rate limits, cooldowns and webhook marks:** Postgres tables, in place of Redis keys.
- **Realtime:** an oRPC event-iterator (SSE) procedure on the api, in place of Socket.IO on the workers. Postgres `LISTEN`/`NOTIFY` carries events from workers to the api.

Afterwards the deploy has no Redis container, no `REDIS_URL`, no `wrk.` public domain and no `VITE_REALTIME_URL`. It has one fewer client library (socket.io-client) and one fewer server library (ioredis).

## What uses Redis today

Everything goes through `packages/queue`, about 500 lines.

| Use | Code | Callers |
| --- | --- | --- |
| `notifications` queue (realtime + web push) | `queue/src/notifications.ts` | `services/notification.ts`, `rpc/procedures/push.ts`; processed in `apps/workers/src/index.ts` |
| `webhook-fanout` and `webhook-delivery` queues | `queue/src/webhooks.ts` | `services/webhook.ts`; processed in workers |
| Coalescing deliveries per (subscription, tab) with custom `jobId`, `getJob`, `getState`, `remove`, `_next` follow-up jobs | `enqueueWebhookDelivery`, `cancelWebhookDeliveries` | `services/webhook.ts` |
| Fixed-window rate limits and cooldowns (`rl:*`) that fail open | `queue/src/rate-limit.ts` | `api/mcp.ts`, `api/export.ts`, `api/v1/auth.ts`, `rpc/ai/limits.ts`, `services/friend.ts` |
| `wh:last:{sub}:{tab}`: last seq pinged (7-day TTL) | `get/set/initLastNotifiedSeq` | `services/webhook.ts` |
| `wh:ann:{seq}`: seq already fanned out, so the sweeper skips it (10-minute TTL) | `markSeqsAnnounced`, `filterUnannouncedSeqs` | `services/webhook.ts` |
| Admin queue page, failed-job retry, Redis ping on the system page | `rpc/procedures/admin.ts` | `admin/routes/_admin/queue.tsx`, `system.tsx` |

Socket.IO runs in the single `workers` process and has no Redis adapter. Realtime reaches it only through the `notifications` queue: `deliverNotification` emits to the room `user:{id}`, then sends web push. The PWA only listens (event `notification`) and never emits.

## Target architecture

```
mutation (api / workers cron)
  └─ enqueueNotification ──► bullmq.notifications (Postgres, schema "bullmq")
                                 └─ workers: web push
                                            + SELECT pg_notify('tab_realtime', {userId, payload})
                                                     │
api instance(s): one LISTEN 'tab_realtime' connection ──► in-process EventPublisher keyed by userId
                                                     │
PWA ◄── SSE ── rpc realtime.subscribe (async generator, keep-alive every 5s)
```

Webhooks and rate limits stay where they are, with Postgres as the storage.

## Decisions (2026-12-21)

| Question | Decision |
| --- | --- |
| Is `DATABASE_URL` pooled? | No, it's direct. `LISTEN`/`NOTIFY` and BullMQ use `DATABASE_URL`; no extra URL is needed. |
| Where does BullMQ data live? | In the app database, in the `bullmq` schema. |
| Drain Redis jobs or drop them? | Drop them. Switch over directly, with no drain workers. |
| Keep Socket.IO for old clients? | No (see below). |
| Release notes for self-hosters | Not yet; there are no releases. Updating the README is enough. |
| PR split | One branch, one PR. |

### Why old clients need no transition window

The PWA updates itself (`apps/pwa/src/lib/sw-update.ts`, from #33). It checks for a new `sw.js` when the app opens or resumes (forced), on focus, on `online`, on every navigation and every 30 minutes. It applies the update with a reload at the next moment nobody would notice: right after opening or resuming, when the app goes to the background, or on navigation. It never does this while there's unsaved work or a toast is showing. An installed app therefore runs the new build within one open or resume of the deploy.

Until a client reloads, an old bundle doesn't break. socket.io-client retries against the removed endpoint with backoff up to 30s, which does no harm. That client also loses live updates for that one session. It still gets web push, and React Query refetches on focus. So nothing has to send to Socket.IO and SSE at the same time.

## Steps (one PR)

The steps are listed in build order; they ship together. Before opening the PR, run the AGENTS.md checks (`pnpm check`, `lint`, `test`, `build`, `build:web`).

### Step 1: rate limits and webhook marks on Postgres

This step replaces the plain key-value use of Redis.

**Schema.** Drizzle migration `0029_*`, hand-written where Drizzle can't express it:

```sql
-- Loss on crash only resets counters, which is acceptable for rate limits.
CREATE UNLOGGED TABLE rate_limit (
  key        text PRIMARY KEY,
  count      integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX rate_limit_expires_idx ON rate_limit (expires_at);

-- Logged: losing it causes duplicate webhook pings.
CREATE TABLE webhook_notified (
  subscription_id text NOT NULL REFERENCES webhook_subscription(id) ON DELETE CASCADE,
  tab_id          text NOT NULL REFERENCES tab(id) ON DELETE CASCADE,
  seq             bigint NOT NULL,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subscription_id, tab_id)
);

CREATE UNLOGGED TABLE webhook_announced (
  seq        bigint PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
```

Drizzle has no `UNLOGGED` option. Declare the tables in the schema so they get types, then write `UNLOGGED` into the generated SQL by hand. Check that `drizzle-kit generate` then reports no diff.

**`consumeRateLimit` as one atomic statement:**

```sql
INSERT INTO rate_limit (key, count, expires_at)
VALUES ($1, 1, now() + make_interval(secs => $2))
ON CONFLICT (key) DO UPDATE SET
  count      = CASE WHEN rate_limit.expires_at <= now() THEN 1 ELSE rate_limit.count + 1 END,
  expires_at = CASE WHEN rate_limit.expires_at <= now() THEN EXCLUDED.expires_at ELSE rate_limit.expires_at END
RETURNING count, ceil(extract(epoch FROM expires_at - now()))::int AS ttl;
```

`peekRateLimit` becomes a plain `SELECT` that treats expired rows as empty. Cooldowns keep their current wrappers.

**Fail open as before.** Use a small dedicated `pg.Pool` (`max: 2`, `statement_timeout: 500`, `connectionTimeoutMillis: 500`) so a slow database can't add latency to every request, and keep the existing `try/catch → allowed`.

**Webhook marks:**

- `get/set/initLastNotifiedSeq` read and upsert `webhook_notified`; `init` uses `ON CONFLICT DO NOTHING`.
- `markSeqsAnnounced` inserts with `unnest($1::bigint[])`; `filterUnannouncedSeqs` does `SELECT seq … WHERE seq = ANY($1) AND expires_at > now()`.

**Cleanup.** Add one workers `node-cron` job every 10 minutes that deletes expired rows from `rate_limit` and `webhook_announced`. Add `webhook_notified` rows older than 7 days to the existing daily prune, matching today's TTL.

**Code layout.** *As built:* the SQL stays in `packages/queue`, with its own small fail-fast pool (`getKvPool`). Exported names are unchanged, so no callers or mocks changed.

**Tests.** Add a `REQUIRE_DB_TESTS` test like `change-feed.db.test.ts` that covers: window reset, 50 concurrent `consumeRateLimit` calls returning exactly `limit` allowed, peek without consuming, and the `init` NX semantics.

### Step 2: BullMQ v6 on Postgres

1. **Upgrade.** Bump `bullmq` to `^6` and add `pg` to `packages/queue` (it's an optional peer dependency of BullMQ). The code uses none of v6's breaking changes: no `repeat`, no `debounce`, no `Scripts` imports. `queue.resume()` isn't called.
2. **Connection.** *As built:* `getQueueConnection()` returns `{ connectionString: DATABASE_URL, max: 3, migrate: true }`, and `src/backend.ts` binds `Queue`/`Worker` to `createPostgresBackend` with `withBackend`. Each queue and worker owns a small pool, and BullMQ uses its default `bullmq` schema.
3. **Migrations.** *As built:* BullMQ 6.9 accepts `migrate: true` on the connection config and runs its migrations on first connect under an advisory lock, so api and workers both migrate safely and no CLI is needed.
4. **Webhook coalescing.** This is the riskiest part. `enqueueWebhookDelivery` relies on `getJob(jobId)`, `getState()` (`delayed`/`waiting`/`prioritized`/`active`), `remove()` and delayed jobs. The BullMQ docs claim parity but don't describe behaviour feature by feature. Port `webhooks.test.ts` to run against a real Postgres backend: test a burst of 20 enqueues producing one delivery, and an enqueue during an `active` job producing one `_next`. Also test `cancelWebhookDeliveries` with `getJobs([...], 0, 1000)` and a retry with exponential backoff at `WEBHOOK_BACKOFF_BASE_MS`. If parity breaks, replace the hand-rolled logic with BullMQ deduplication (`opts.deduplication`, which supports TTL and replace) rather than working around it.
5. **Admin.** *As built:* v6 dropped the `paused` job type from `getJobCounts`. Otherwise `queue.overview` and `retry` stay unchanged (`getJobCounts`, `getJobs`, `isPaused`, `getJob().retry()`). The system page's "Redis ping" becomes a "Queue" check: `SELECT 1` on the queue pool, plus job counts. Rename `redis` → `queue` in the procedure output and `system.tsx`. Update the queue page description ("BullMQ notifications queue (Postgres)").
6. **Cutover: drop, no drain.** Jobs still in Redis at deploy time are lost:
   - Undelivered notifications: realtime gets covered by the refetch on reconnect; the web push for them is lost.
   - Pending webhook deliveries and retries: lost.
   - The `wh:last` marks: these start empty, so a subscription's next ping starts from the change that triggered it (`initLastNotifiedSeq(seq - 1)`). Receivers catch up through `GET /changes` from their own cursor.

   Deploy at a quiet hour. Webhook subscribers lose nothing permanently, because the change feed holds every change.
7. **Load.** Postgres now takes the queue writes: about 3 rows per notification plus their updates. Keep `removeOnComplete`/`removeOnFail` as they are, and watch table bloat and autovacuum on the `bullmq` schema for the first week.

### Step 3: realtime over oRPC (SSE)

**Server side**

1. **Postgres bridge**, *as built:* in `packages/queue/src/realtime.ts` rather than a new package:
   - `publishRealtime(userId, payload)`: `SELECT pg_notify('tab_realtime', $1)` with `{ u, p }` JSON. NOTIFY payloads are limited to 8,000 bytes. Above about 7,500 bytes, send `{ u, p: { type: "resync" } }` and log a warning. `NotificationPayload` objects are small today, so this is a safeguard.
   - `createRealtimeHub(url)`: one dedicated `pg.Client` running `LISTEN tab_realtime`. It reconnects with backoff (1s → 30s) and republishes each message into an `EventPublisher<Record<string, NotificationPayload>>` from `@orpc/server` under key `user:{u}`. After a reconnect it publishes `{ type: "resync" }` to every subscriber, because messages sent during the gap are lost.
2. **Procedure** `realtime.subscribe` in `packages/rpc`. It's an authed `async function*` that first yields `{ type: "ready" }`, then `yield* hub.subscribe(\`user:${userId}\`, { signal })`. The api starts the hub at boot and injects it like other singletons. Workers never import it.
3. **Api handler.** `RPCHandler` already uses the defaults for `eventIteratorKeepAliveEnabled` (on) and the 5s interval; keep them. Hono has no compression middleware here, so SSE isn't buffered. The proxy in front of the api (Dokploy's Traefik and/or Cloudflare) must not buffer `text/event-stream`, and the 5s keep-alive stays under any 100s idle timeout.
4. **Workers.** In `deliverNotification`, replace `io.to(...).emit` with `publishRealtime`, for both the payload and `push_resubscription_required`. Keep the queue: web push still needs retries, and realtime and push stay on one path.

**Client (PWA)**

5. **Rewrite `apps/pwa/src/lib/realtime-manager.ts` behind the same public API** (`getState`, `addNotificationListener`, `addStateListener`, `connect`, `disconnect`, `ConnectionState`). Then `use-notifications.ts`, `bottom-navbar.tsx` and `_authenticated.tsx` don't change.
   - `connect()` runs a loop: `for await (const e of await orpcClient.realtime.subscribe(undefined, { signal }))`. Set `connected` on `ready`, and treat `resync` as `invalidateAfterReconnect`. The existing `reconnecting → connected` transition already invalidates queries, so missed events are covered the same way as today.
   - When the stream ends or fails, go to `reconnecting` and retry with backoff (1s → 30s, with jitter). Retry immediately on `online` and on `visibilitychange` to visible. Stop on `UNAUTHORIZED`.
   - `disconnect()` aborts the `AbortController`.
6. **Service worker.** `sw.ts` already excludes `/rpc` from navigation fallback. Check that no runtime-caching route matches `/rpc` streams.
7. **HTTP/1.1 limit.** Each open tab holds one stream to `api.`, and HTTP/1.1 allows only 6 connections per origin. Check that `api.tabit.in` is served over HTTP/2 or HTTP/3.

**Rollout:** the switch happens in a single deploy. Old bundles lose live updates until their silent update; see "Why old clients need no transition window".

### Step 4: cleanup

- Remove `ioredis`, `socket.io`, `socket.io-client` and `REDIS_URL` (compose, `.env.example`, Doppler).
- Remove `VITE_REALTIME_URL` (compose, Dockerfile `ARG`, `.env.example`), the `wrk.` domain and workers' `CORS_ORIGIN`. Workers keep `:3002/health` on the internal network only, for `WORKERS_HEALTH_URL`.
- Docs: in `README.md`, update the self-host requirements, env table, Caddy example (drop the `wrk.` block and the WebSocket note), both mermaid diagrams and the tech stack. Update `docs/webhooks.md` ("queues in Redis" → Postgres). The admin queue page copy changes too.
- Align all `@orpc/*` packages on one version. Today `rpc` and `api` use `^1.10` while `pwa` and `admin` use `^1.14`.

## Connection budget (as built, worst case)

Every pool opens connections only when it needs them, and closes idle ones after about 10s (the `pg` default), so the steady state is well below these maximums.

| Process | App pool (`db`) | Queue pools (3 per Queue/Worker) | LISTEN connections | KV pool | Max |
| --- | --- | --- | --- | --- | --- |
| api | 10 | 3 queues × 3 = 9 | 1 (realtime) | 2 | ~22 |
| workers | 10 | 3 queues + 3 workers = 6 × 3 = 18 | 3 (one per Worker) | 2 | ~33 |

Check this against the database's `max_connections` (about 55 at the worst case for one api and one workers instance). Every `LISTEN` connection must be a **direct session**, not PgBouncer in transaction mode.

## Risks

| Risk | Mitigation |
| --- | --- |
| A pooled `DATABASE_URL` appears later (e.g. a self-hoster's), so `LISTEN` and BullMQ wake-ups fail silently | Add a startup check that LISTEN/NOTIFY round-trips within 2s and logs an error if not. The README says the URL must be direct. |
| BullMQ Postgres behaviour differs for `getState`/`remove`/delays | Step 2 item 4 tests against a real database; fall back to `deduplication`. |
| Jobs in Redis at deploy time are lost (decided) | Deploy at a quiet hour; see Step 2 item 6. |
| Queue writes add vacuum and IO load to the main database | Short retention, watch for a week; a dedicated database is possible later (only the URL changes). |
| A proxy buffers SSE | Test locally behind Caddy before merging; after deploying, smoke-test production with `curl -N` against `realtime.subscribe`. |
| Events lost during an api restart | Same as Socket.IO today: the client reconnects, then invalidates queries. |

## Before deploying

- Check that `max_connections` on the production Postgres covers the budget above, with room to spare.
- After deploying, run `curl -N` with a session cookie against the `realtime.subscribe` route to confirm the proxy doesn't buffer SSE, and check that `api.tabit.in` uses HTTP/2.
- Remove the `wrk.tabit.in` route and the Redis service from Dokploy once the deploy is healthy.
