import {
  webhook as webhookData,
  oauthApp,
  user as userData,
  onChangesCommitted,
  ledgerSync,
  LedgerSyncError,
  toApiChanges,
  getSafeHeadSeq,
  getFannedOutSeq,
  setFannedOutSeq,
  pruneChangeLog,
  webhookStatus,
} from "data";
import {
  cancelWebhookDeliveries,
  enqueueWebhookDelivery,
  enqueueWebhookFanout,
  filterUnannouncedSeqs,
  getLastNotifiedSeq,
  initLastNotifiedSeq,
  markSeqsAnnounced,
  setLastNotifiedSeq,
  WEBHOOK_MAX_ATTEMPTS,
  type WebhookDeliveryJobData,
  type WebhookFanoutJobData,
} from "queue";
import { createHash } from "node:crypto";
import { createId } from "shared";
import { log, withSpan } from "otel";
import { ok, err, type Result } from "./types.js";
import {
  decryptWebhookSecret,
  webhookUsesDevKey,
  encryptWebhookSecret,
  generateWebhookSecret,
} from "./webhook-crypto.js";
import { sendWebhook, type SendInput, type SendOutcome } from "./webhook-send.js";
import { registeredHosts, validateWebhookUrl } from "./webhook-url.js";

const SECRET_UNREADABLE =
  "Signing secret can't be decrypted (WEBHOOK_SECRET_ENCRYPTION_KEY changed?). Rotate the secret to resume.";

/** Decrypts a stored secret; null (and a loud log) when the key no longer fits. */
function readSecret(sub: { id: string; secret: string }): string | null {
  try {
    return decryptWebhookSecret(sub.secret);
  } catch (e) {
    log("error", "Webhook secret could not be decrypted", {
      event: "webhook.secret.unreadable",
      subscriptionId: sub.id,
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

/** Continuous failure for this long disables the subscription. */
export const DISABLE_AFTER_FAILING_MS = 3 * 24 * 60 * 60 * 1000;

const isProduction = () => process.env.NODE_ENV === "production";

export type WebhookEvent =
  | { id: string; type: "tab.changed"; tabId: string; cursor: string; occurredAt: string }
  | { id: string; type: "ping"; occurredAt: string }
  /** Sent once when a URL is saved; the receiver must echo `challenge` in a JSON body. */
  | { id: string; type: "verification"; challenge: string; occurredAt: string };

/** Event types a v1 subscription can receive (`<kind>.<op>`). */
export const WEBHOOK_EVENT_TYPES = [
  "expense.created",
  "expense.updated",
  "expense.deleted",
  "settlement.created",
  "settlement.updated",
  "settlement.deleted",
  "tab.created",
  "tab.updated",
  "tab.deleted",
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

/** The REST API's per-entity event. Carries ids and a version only, never names or amounts. */
export type WebhookEventV1 = {
  id: string;
  type: WebhookEventType;
  createdAt: string;
  data: { tabId: string; entityId: string; version: string | null };
};

/** Stable across retries and unique per change. */
export function v1EventId(subscriptionId: string, kind: string, entityId: string, seq: string): string {
  const h = createHash("sha256").update(`${subscriptionId}|${kind}|${entityId}|${seq}`).digest("hex");
  return `evt_${h.slice(0, 24)}`;
}

/** Validates and normalises a subscription's `events`. Null means "all". */
function normalizeEvents(events: unknown): Result<WebhookEventType[] | null> {
  if (events === undefined || events === null) return ok(null);
  const valid = `Valid events: ${WEBHOOK_EVENT_TYPES.join(", ")}`;
  if (!Array.isArray(events) || events.length === 0) {
    return err(`events must be a non-empty array of event types. ${valid}`, 400);
  }
  const unknown = events.filter((e) => typeof e !== "string" || !(WEBHOOK_EVENT_TYPES as readonly string[]).includes(e));
  if (unknown.length > 0) return err(`Unknown event type(s): ${unknown.map(String).join(", ")}. ${valid}`, 400);
  const uniq = WEBHOOK_EVENT_TYPES.filter((t) => events.includes(t));
  return ok(uniq.length === WEBHOOK_EVENT_TYPES.length ? null : uniq);
}

function encodeDeliveryCursor(d: { createdAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify([d.createdAt.toISOString(), d.id])).toString("base64url");
}

function decodeDeliveryCursor(cursor: string): { createdAt: Date; id: string } | null {
  try {
    const v = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "string") {
      const createdAt = new Date(v[0]);
      if (!Number.isNaN(createdAt.getTime())) return { createdAt, id: v[1] };
    }
  } catch {
    /* fall through */
  }
  return null;
}

export function newEventId(): string {
  return `evt_${createId()}`;
}

/** Strips query and fragment: webhook URLs may carry tokens, so they never reach logs. */
export function safeUrlForLog(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return "invalid-url";
  }
}

export type SubscriptionView = {
  id: string;
  url: string;
  status: "active" | "failing" | "disabled";
  createdAt: Date;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  failureCount: number;
  disabledAt: Date | null;
  disabledReason: string | null;
};

function view(row: Awaited<ReturnType<typeof webhookData.get>> & {}): SubscriptionView {
  return {
    id: row.id,
    url: row.url,
    status: webhookStatus(row),
    createdAt: row.createdAt,
    lastSuccessAt: row.lastSuccessAt,
    lastFailureAt: row.lastFailureAt,
    failureCount: row.failureCount,
    disabledAt: row.disabledAt,
    disabledReason: row.disabledReason,
  };
}

async function validateForClient(clientId: string, url: string): Promise<Result<URL>> {
  const client = await oauthApp.getClient(clientId);
  if (!client || client.disabled) return err("This app is not registered or is disabled", 403);
  const check = validateWebhookUrl(url, {
    allowedHosts: registeredHosts(client),
    production: isProduction(),
  });
  return check.ok ? ok(check.url) : err(check.error, 400);
}

function echoesChallenge(body: string | undefined, challenge: string): boolean {
  try {
    const j = JSON.parse(body ?? "") as { challenge?: unknown };
    return j.challenge === challenge;
  } catch {
    return false;
  }
}

async function putSubscription(
userId: string,
clientId: string,
rawUrl: string,
mode: { format: "legacy" | "v1"; events: string[] | null },
deps: { send?: (i: SendInput) => Promise<SendOutcome> } = {},
): Promise<Result<{ id: string; url: string; secret?: string; createdAt: Date; created: boolean }>> {
  const valid = await validateForClient(clientId, rawUrl);
  if (!valid.success) return valid;
  const url = valid.data.toString();
  const existing = await webhookData.get(clientId, userId);
  if (existing?.format === "v1" && mode.format === "legacy") {
    // Never silently turn per-entity events back into coalesced pings.
    return err(
      "This app already has a REST API (v1) webhook subscription. Manage it with PUT /api/v1/webhooks/subscription, or DELETE it first to use the legacy format.",
      409,
    );
  }
  const secret = generateWebhookSecret();
  const signingSecret = existing ? readSecret(existing) : secret;

  // Ownership proof: client metadata is self-declared (dynamic registration),
  // so the URL must answer a signed challenge before anything is stored.
  const challenge = createId();
  const event: WebhookEvent = {
    id: newEventId(),
    type: "verification",
    challenge,
    occurredAt: new Date().toISOString(),
  };
  const out = await (deps.send ?? sendWebhook)({
    url,
    secret: signingSecret ?? secret,
    body: JSON.stringify(event),
    eventId: event.id,
    deliveryId: `verify_${createId()}`,
    allowLoopback: !isProduction(),
  });
  if (out.kind !== "ok" || !echoesChallenge(out.body, challenge)) {
    return err(
      out.kind === "retry"
        ? `Could not reach the URL (${out.error}). It must answer the verification request.`
        : "The URL did not confirm ownership. Answer the `verification` event with 2xx and a JSON body {\"challenge\": <the challenge from the request>}.",
      400,
    );
  }
  const { row, created } = await webhookData.upsert({
    clientId,
    userId,
    url,
    secret: encryptWebhookSecret(secret),
    format: mode.format,
    events: mode.events,
  });
  log("info", "Webhook subscription saved", {
    event: "webhook.subscription.saved",
    subscriptionId: row.id,
    clientId,
    userId,
    created,
    url: safeUrlForLog(url),
  });
  return ok({
    id: row.id,
    url: row.url,
    createdAt: row.createdAt,
    created,
    ...(created ? { secret } : {}),
  });
}

export const webhookService = {
  /** Creates or updates the caller's subscription. The secret is returned only when created. */
  put: async (
    userId: string,
    clientId: string,
    rawUrl: string,
    deps: { send?: (i: SendInput) => Promise<SendOutcome> } = {},
  ): Promise<Result<{ id: string; url: string; secret?: string; createdAt: Date; created: boolean }>> =>
    putSubscription(userId, clientId, rawUrl, { format: "legacy", events: null }, deps),

  /** v1: creates or updates the subscription as a per-entity event subscription. */
  putV1: async (
    userId: string,
    clientId: string,
    input: { url: string; events?: unknown },
    deps: { send?: (i: SendInput) => Promise<SendOutcome> } = {},
  ): Promise<
    Result<{ id: string; url: string; events: string[]; secret?: string; createdAt: Date; created: boolean }>
  > => {
    const events = normalizeEvents(input.events);
    if (!events.success) return events;
    const r = await putSubscription(userId, clientId, input.url, { format: "v1", events: events.data }, deps);
    if (!r.success) return r;
    return ok({ ...r.data, events: events.data ?? [...WEBHOOK_EVENT_TYPES] });
  },

  getV1: async (
    userId: string,
    clientId: string,
  ): Promise<
    Result<{
      id: string;
      url: string;
      events: string[];
      status: "active" | "failing" | "disabled";
      createdAt: Date;
      lastDeliveryAt: Date | null;
      lastStatus: string | null;
    }>
  > => {
    const row = await webhookData.get(clientId, userId);
    if (!row) return err("No webhook subscription", 404);
    const last = await webhookData.latestDelivery(row.id);
    return ok({
      id: row.id,
      url: row.url,
      events: row.events ?? [...WEBHOOK_EVENT_TYPES],
      status: webhookStatus(row),
      createdAt: row.createdAt,
      lastDeliveryAt: last?.createdAt ?? null,
      lastStatus: last?.status ?? null,
    });
  },

  listDeliveries: async (
    userId: string,
    clientId: string,
    opts: { limit?: number; cursor?: string } = {},
  ): Promise<
    Result<{
      items: Array<{
        id: string;
        eventId: string;
        tabId: string | null;
        status: string;
        attempts: number;
        lastStatusCode: number | null;
        lastError: string | null;
        createdAt: Date;
      }>;
      nextCursor: string | null;
    }>
  > => {
    const row = await webhookData.get(clientId, userId);
    if (!row) return err("No webhook subscription", 404);
    const after = opts.cursor === undefined ? undefined : decodeDeliveryCursor(opts.cursor);
    if (opts.cursor !== undefined && !after) return err("invalid cursor", 400);
    const limit = Math.min(Math.max(Math.floor(opts.limit ?? 50), 1), 200);
    const rows = await webhookData.listDeliveries(row.id, { limit: limit + 1, after: after ?? undefined });
    const page = rows.slice(0, limit);
    return ok({
      items: page.map((d) => ({
        id: d.id,
        eventId: d.eventId,
        tabId: d.tabId,
        status: d.status,
        attempts: d.attempts,
        lastStatusCode: d.lastStatusCode,
        lastError: d.lastError,
        createdAt: d.createdAt,
      })),
      nextCursor: rows.length > limit ? encodeDeliveryCursor(page[page.length - 1]!) : null,
    });
  },

  get: async (userId: string, clientId: string): Promise<Result<SubscriptionView>> => {
    const row = await webhookData.get(clientId, userId);
    return row ? ok(view(row)) : err("No webhook subscription", 404);
  },

  rotateSecret: async (userId: string, clientId: string): Promise<Result<{ id: string; secret: string }>> => {
    const row = await webhookData.get(clientId, userId);
    if (!row) return err("No webhook subscription", 404);
    const secret = generateWebhookSecret();
    await webhookData.setSecret(row.id, encryptWebhookSecret(secret));
    log("info", "Webhook secret rotated", {
      event: "webhook.secret.rotated",
      subscriptionId: row.id,
      clientId,
      userId,
    });
    return ok({ id: row.id, secret });
  },

  remove: async (userId: string, clientId: string): Promise<Result<void>> => {
    const row = await webhookData.get(clientId, userId);
    if (!row) return err("No webhook subscription", 404);
    await webhookData.deleteById(row.id);
    await cancelWebhookDeliveries(row.id).catch(() => {});
    log("info", "Webhook subscription deleted", {
      event: "webhook.subscription.deleted",
      subscriptionId: row.id,
      clientId,
      userId,
    });
    return ok(undefined);
  },

  /** Sends a `ping` now and reports what the receiver answered. */
  test: async (
    userId: string,
    clientId: string,
    deps: { send?: (i: SendInput) => Promise<SendOutcome> } = {},
  ): Promise<Result<{ delivered: boolean; statusCode: number | null; error: string | null; durationMs: number }>> => {
    const row = await webhookData.get(clientId, userId);
    if (!row) return err("No webhook subscription", 404);
    const event: WebhookEvent = { id: newEventId(), type: "ping", occurredAt: new Date().toISOString() };
    const secret = readSecret(row);
    if (secret === null) {
      await webhookData.disable(row.id, SECRET_UNREADABLE);
      return err(SECRET_UNREADABLE, 409);
    }
    const out = await (deps.send ?? sendWebhook)({
      url: row.url,
      secret,
      body: JSON.stringify(event),
      eventId: event.id,
      deliveryId: `test_${createId()}`,
      allowLoopback: !isProduction(),
    });
    log("info", "Webhook ping sent", {
      event: "webhook.ping",
      eventId: event.id,
      subscriptionId: row.id,
      url: safeUrlForLog(row.url),
      status: out.kind === "ok" ? out.statusCode : out.kind === "gone" ? 410 : (out.statusCode ?? "error"),
      durationMs: out.durationMs,
    });
    if (out.kind === "gone") {
      await webhookData.deleteById(row.id);
      return ok({ delivered: false, statusCode: 410, error: "Receiver answered 410 Gone; subscription removed", durationMs: out.durationMs });
    }
    return ok({
      delivered: out.kind === "ok",
      statusCode: out.statusCode,
      error: out.kind === "retry" ? out.error : null,
      durationMs: out.durationMs,
    });
  },

  /** Called before an app is disconnected: pending pings must not be sent. */
  onAppDisconnected: async (userId: string, clientId: string): Promise<void> => {
    const row = await webhookData.get(clientId, userId);
    if (row) await cancelWebhookDeliveries(row.id).catch(() => {});
  },

  /**
   * Fan-out: one delayed, coalesced delivery per subscription of everyone who
   * should hear about a change in this tab.
   */
  fanout: async (data: WebhookFanoutJobData): Promise<{ queued: number; coalesced: number }> => {
    const { current, removed } = await webhookData.tabAudience(data.tabId);
    // Someone who lost access hears only about changes up to their own removal.
    const audience = [...current, ...[...removed].filter(([, at]) => at >= data.seq).map(([u]) => u)];
    const subs = await webhookData.listActiveForUsers(audience);
    let queued = 0;
    let coalesced = 0;
    for (const sub of subs) {
      if (sub.format === "v1") await initLastNotifiedSeq(sub.id, data.tabId, data.seq - 1);
      const eventId = newEventId();
      const deliveryId = await webhookData.createDelivery({
        subscriptionId: sub.id,
        eventId,
        tabId: data.tabId,
      });
      const job: WebhookDeliveryJobData = {
        subscriptionId: sub.id,
        tabId: data.tabId,
        eventId,
        deliveryId,
        seq: data.seq,
        occurredAt: new Date().toISOString(),
      };
      if (await enqueueWebhookDelivery(job)) queued++;
      else {
        coalesced++;
        await webhookData.deleteDelivery(deliveryId);
      }
    }
    return { queued, coalesced };
  },

  /**
   * Sends one queued ping. Throws when it should be retried (BullMQ backs off);
   * returns normally for success, drops and 410.
   */
  deliver: async (
    data: WebhookDeliveryJobData,
    ctx: { attemptsMade: number; maxAttempts?: number },
    deps: { send?: (i: SendInput) => Promise<SendOutcome> } = {},
  ): Promise<{ status: "succeeded" | "dropped" | "gone" | "skipped" }> =>
    withSpan("webhook.deliver", { "webhook.subscription_id": data.subscriptionId, "webhook.event_id": data.eventId }, async () => {
      const attempt = ctx.attemptsMade + 1;
      const maxAttempts = ctx.maxAttempts ?? WEBHOOK_MAX_ATTEMPTS;
      const finish = (status: string, error: string | null = null, code: number | null = null) =>
        webhookData.updateDelivery(data.deliveryId, { status, attempts: attempt, lastError: error, lastStatusCode: code });
      const drop = async (reason: string, removeSubscription: boolean) => {
        if (removeSubscription) await webhookData.deleteById(data.subscriptionId);
        await finish("dropped", reason);
        log("info", "Webhook delivery dropped", {
          event: "webhook.delivery",
          eventId: data.eventId,
          subscriptionId: data.subscriptionId,
          status: "dropped",
          reason,
        });
        return { status: "dropped" as const };
      };

      const sub = await webhookData.getById(data.subscriptionId);
      if (!sub) {
        try {
          await finish("dropped", "subscription removed");
        } catch {
          // the delivery row may be gone with the subscription
        }
        return { status: "dropped" };
      }
      if (sub.disabledAt) return drop("subscription disabled", false);

      // Consent, client and account are re-checked on every send, so a
      // revoked app or a banned user gets nothing even from queued pings.
      const [client, consent, access, audience] = await Promise.all([
        oauthApp.getClient(sub.clientId),
        oauthApp.hasConsent(sub.userId, sub.clientId),
        userData.getAccessStatus(sub.userId),
        webhookData.tabAudience(data.tabId),
      ]);
      if (!client || client.disabled || !consent || access === "missing") {
        return drop("access revoked", true);
      }
      if (access === "banned") return drop("user suspended", false);
      if (!audience.current.includes(sub.userId) && !((audience.removed.get(sub.userId) ?? -1) >= data.seq)) {
        return drop("not a member of this tab", false);
      }

      // Duplicate fan-outs (listener + sweeper) for something already announced.
      const last = await getLastNotifiedSeq(sub.id, data.tabId);
      if (last !== null && data.seq <= last) {
        await finish("skipped", "already notified");
        return { status: "skipped" };
      }

      const secret = readSecret(sub);
      if (secret === null) {
        await webhookData.disable(sub.id, SECRET_UNREADABLE);
        return drop(SECRET_UNREADABLE, false);
      }

      const failDelivery = async (error: string, statusCode: number | null) => {
        const final = attempt >= maxAttempts;
        await finish(final ? "failed" : "retrying", error, statusCode);
        const state = await webhookData.markFailure(sub.id, { final });
        if (state?.failingSince && Date.now() - state.failingSince.getTime() >= DISABLE_AFTER_FAILING_MS) {
          await webhookData.disable(sub.id, `Failing for 3 days: ${error}`);
          log("warn", "Webhook subscription disabled", {
            event: "webhook.subscription.disabled",
            subscriptionId: sub.id,
            reason: error,
          });
        }
        throw new Error(error);
      };

      if (sub.format === "v1") {
        // One signed event per changed entity since the last successful send.
        // Read and send in chunks, advancing the watermark after each chunk, so a
        // huge backlog is neither dropped nor held in memory, and a failure
        // resumes where the last successful chunk ended.
        const wanted = sub.events ? new Set<string>(sub.events) : null;
        const PAGES_PER_CHUNK = 5;
        let cursor = String(last ?? data.seq - 1);
        let lastCode: number | null = null;
        let more = true;
        while (more) {
          const events: WebhookEventV1[] = [];
          try {
            for (let page = 0; page < PAGES_PER_CHUNK && more; page++) {
              const res = await ledgerSync.getChanges({
                userId: sub.userId,
                cursor,
                tabIds: [data.tabId],
                limit: 200,
                timeZone: null,
              });
              for (const c of toApiChanges(res.changes)) {
                const type = `${c.kind}.${c.op}` as WebhookEventType;
                if (wanted && !wanted.has(type)) continue;
                events.push({
                  id: v1EventId(sub.id, c.kind, c.id, c.seq),
                  type,
                  createdAt: c.occurredAt,
                  data: { tabId: c.tabId, entityId: c.id, version: c.version },
                });
              }
              cursor = res.nextCursor;
              more = res.hasMore;
            }
          } catch (e) {
            if (e instanceof LedgerSyncError && e.code === "cursor_expired") {
              // The watermark is older than the retained history: the gap cannot
              // be replayed. Move to now; the receiver recovers by re-reading.
              await setLastNotifiedSeq(sub.id, data.tabId, await getSafeHeadSeq());
              log("warn", "Webhook watermark expired", {
                event: "webhook.watermark.expired",
                subscriptionId: sub.id,
                tabId: data.tabId,
              });
              await finish("skipped", "history expired; receiver must resync");
              return { status: "skipped" };
            }
            throw e;
          }
          for (const event of events) {
            const out = await (deps.send ?? sendWebhook)({
              url: sub.url,
              secret,
              body: JSON.stringify(event),
              eventId: event.id,
              deliveryId: data.deliveryId,
              allowLoopback: !isProduction(),
            });
            log(out.kind === "retry" ? "warn" : "info", "Webhook delivery", {
              event: "webhook.delivery",
              eventId: event.id,
              deliveryId: data.deliveryId,
              subscriptionId: sub.id,
              tabId: data.tabId,
              type: event.type,
              attempt,
              status: out.kind === "gone" ? 410 : (out.statusCode ?? "error"),
              outcome: out.kind,
              durationMs: out.durationMs,
              url: safeUrlForLog(sub.url),
            });
            if (out.kind === "gone") {
              await webhookData.deleteById(sub.id);
              await finish("gone", "receiver answered 410", 410);
              return { status: "gone" };
            }
            if (out.kind === "retry") return failDelivery(out.error, out.statusCode);
            lastCode = out.statusCode;
          }
          // Everything read so far was delivered: never resend it.
          await setLastNotifiedSeq(sub.id, data.tabId, Number(cursor));
        }
        await webhookData.markSuccess(sub.id);
        await finish("succeeded", null, lastCode);
        return { status: "succeeded" };
      }

      // The settled head, never the raw head: a lower seq may still be committing.
      const cursor = await getSafeHeadSeq();
      const event: WebhookEvent = {
        id: data.eventId,
        type: "tab.changed",
        tabId: data.tabId,
        cursor: String(cursor),
        occurredAt: data.occurredAt,
      };
      const out = await (deps.send ?? sendWebhook)({
        url: sub.url,
        secret,
        body: JSON.stringify(event),
        eventId: data.eventId,
        deliveryId: data.deliveryId,
        allowLoopback: !isProduction(),
      });

      const statusForLog = out.kind === "gone" ? 410 : out.statusCode;
      log(out.kind === "retry" ? "warn" : "info", "Webhook delivery", {
        event: "webhook.delivery",
        eventId: data.eventId,
        deliveryId: data.deliveryId,
        subscriptionId: sub.id,
        tabId: data.tabId,
        attempt,
        status: statusForLog ?? "error",
        outcome: out.kind,
        durationMs: out.durationMs,
        url: safeUrlForLog(sub.url),
      });

      if (out.kind === "ok") {
        await webhookData.markSuccess(sub.id);
        await setLastNotifiedSeq(sub.id, data.tabId, cursor);
        await finish("succeeded", null, out.statusCode);
        return { status: "succeeded" };
      }
      if (out.kind === "gone") {
        await webhookData.deleteById(sub.id);
        await finish("gone", "receiver answered 410", 410);
        return { status: "gone" };
      }

      const final = attempt >= maxAttempts;
      await finish(final ? "failed" : "retrying", out.error, out.statusCode);
      const state = await webhookData.markFailure(sub.id, { final });
      if (state?.failingSince && Date.now() - state.failingSince.getTime() >= DISABLE_AFTER_FAILING_MS) {
        await webhookData.disable(sub.id, `Failing for 3 days: ${out.error}`);
        log("warn", "Webhook subscription disabled", {
          event: "webhook.subscription.disabled",
          subscriptionId: sub.id,
          reason: out.error,
        });
      }
      throw new Error(out.error);
    }),

  /**
   * Safety net for a crash between commit and enqueue: re-enqueues fan-out for
   * change_log rows older than a grace period that fan-out never advanced past.
   * Duplicates are harmless (coalescing + `getLastNotifiedSeq`).
   */
  sweep: async (graceMs = 15_000): Promise<{ tabs: number; upTo: number }> => {
    const fanned = await getFannedOutSeq();
    const rows = await webhookData.listUnfannedChanges(fanned, 1000);
    const cutoff = Date.now() - graceMs;
    const ready: typeof rows = [];
    for (const r of rows) {
      if (r.createdAt.getTime() > cutoff) break; // keep the watermark contiguous
      ready.push(r);
    }
    if (ready.length === 0) return { tabs: 0, upTo: fanned };
    // Rows the commit listener already announced need no second fan-out.
    const missed = new Set(await filterUnannouncedSeqs(ready.map((r) => r.seq)));
    const maxByTab = new Map<string, number>();
    for (const r of ready) {
      if (missed.has(r.seq)) maxByTab.set(r.tabId, Math.max(maxByTab.get(r.tabId) ?? 0, r.seq));
    }
    for (const [tabId, seq] of maxByTab) await enqueueWebhookFanout(tabId, seq);
    const upTo = ready[ready.length - 1]!.seq;
    await setFannedOutSeq(upTo);
    return { tabs: maxByTab.size, upTo };
  },

  /** Daily: drop expired change_log rows and old delivery rows. */
  prune: async (): Promise<{ changes: number; deliveries: number }> => {
    const [changes, deliveries] = await Promise.all([pruneChangeLog(), webhookData.pruneDeliveries()]);
    log("info", "Pruned change feed and webhook deliveries", {
      event: "webhook.prune",
      changes,
      deliveries,
    });
    return { changes, deliveries };
  },
};

let listenerRegistered = false;

/**
 * Enqueues webhook fan-out after each committed change. Idempotent; call once
 * at startup in every process that writes ledger rows (api, workers).
 */
export function registerWebhookFanoutListener(): void {
  if (listenerRegistered) return;
  listenerRegistered = true;
  if (webhookUsesDevKey()) {
    log("warn", "WEBHOOK_SECRET_ENCRYPTION_KEY is not set; using a dev-only key. Webhook secrets become unreadable if it changes.", {
      event: "webhook.key.dev_fallback",
    });
  }
  onChangesCommitted(async ({ tabIds, seq, seqs }) => {
    for (const tabId of tabIds) {
      try {
        await enqueueWebhookFanout(tabId, seq);
        await markSeqsAnnounced(seqs);
      } catch (e) {
        log("warn", "Webhook fan-out enqueue failed; the sweeper will retry", {
          tabId,
          seq,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  });
}
