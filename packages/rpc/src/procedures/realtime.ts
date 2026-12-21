import { EventPublisher } from "@orpc/server";
import type { NotificationPayload } from "models";
import { log } from "otel";
import { listenRealtime, type RealtimeControl, type RealtimeListener } from "queue";
import { base, requireAuth } from "../auth-middleware.js";

/** What a realtime stream yields: notifications, plus control events. */
export type RealtimeEvent = NotificationPayload | RealtimeControl | { type: "ready" };

/** Fans out events from Postgres LISTEN to the streams open on this api instance, by user. */
const publisher = new EventPublisher<Record<string, RealtimeEvent>>({ maxBufferedEvents: 100 });
const userKey = (userId: string) => `user:${userId}`;
/** Users with an open stream here, so a reconnect can tell each to resync. */
const openStreams = new Map<string, number>();
let listener: RealtimeListener | null = null;

/** Starts the LISTEN connection. Call once at api startup. */
export function startRealtime(): RealtimeListener {
  if (listener) return listener;
  listener = listenRealtime({
    onMessage: ({ userId, payload }) => publisher.publish(userKey(userId), payload),
    onReconnect: () => {
      log("info", "Realtime listener reconnected; asking open streams to resync", {
        users: openStreams.size,
      });
      for (const userId of openStreams.keys()) publisher.publish(userKey(userId), { type: "resync" });
    },
    onError: (error) => log("warn", "Realtime listener error", { error: String(error) }),
  });
  return listener;
}

export const realtimeProcedures = {
  /**
   * The signed-in user's live notifications, as an event stream (SSE). Yields
   * `{ type: "ready" }` first, then events as they happen. Events sent while
   * the stream was closed are not replayed: refetch on `ready` after a reconnect
   * and on `resync`.
   */
  subscribe: base.use(requireAuth).handler(async function* ({ context, signal }): AsyncGenerator<RealtimeEvent> {
    const userId = context.userId!;
    openStreams.set(userId, (openStreams.get(userId) ?? 0) + 1);
    try {
      // Subscribe before announcing readiness, so nothing sent after "ready" is missed.
      const events = publisher.subscribe(userKey(userId), { signal });
      yield { type: "ready" };
      yield* events;
    } finally {
      const n = (openStreams.get(userId) ?? 1) - 1;
      if (n > 0) openStreams.set(userId, n);
      else openStreams.delete(userId);
    }
  }),
};
