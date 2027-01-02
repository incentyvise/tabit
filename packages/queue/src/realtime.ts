import pg from "pg";
import type { NotificationPayload } from "models";
import { getKvPool } from "./connection.js";

/** Postgres NOTIFY channel that carries realtime events from background jobs to api instances. */
export const REALTIME_CHANNEL = "tab_realtime";

/** NOTIFY payloads must stay under 8000 bytes; leave room for the envelope. */
const MAX_PAYLOAD_BYTES = 7500;

export type RealtimeMessage = { userId: string; payload: NotificationPayload | RealtimeControl };

/**
 * Not notifications: `resync` tells the client to refetch everything it shows;
 * `push_resubscription_required` asks the devices whose push endpoints were
 * rejected to subscribe again; `picture_changed` says someone the client may be
 * showing has a new profile picture, or none any more.
 */
export type RealtimeControl =
  | { type: "resync" }
  | { type: "push_resubscription_required"; endpoints: string[] }
  | { type: "picture_changed"; userId: string };

/**
 * Sends `payload` to every open realtime stream of one or more users, on every api
 * instance. Fire and forget: realtime is best effort (clients refetch on
 * reconnect), so a failure here must not fail the job that sent it.
 */
export async function publishRealtime(
  userIds: string | string[],
  payload: NotificationPayload | RealtimeControl,
): Promise<void> {
  const bodies = [userIds].flat().map((userId) => {
    const body = JSON.stringify({ u: userId, p: payload });
    if (Buffer.byteLength(body) <= MAX_PAYLOAD_BYTES) return body;
    return JSON.stringify({ u: userId, p: { type: "resync" } satisfies RealtimeControl });
  });
  await getKvPool().query("SELECT pg_notify($1, body) FROM unnest($2::text[]) AS body", [REALTIME_CHANNEL, bodies]);
}

export type RealtimeListener = {
  /** Resolves once the first LISTEN is in place. */
  ready: Promise<void>;
  close: () => Promise<void>;
};

/**
 * Holds one dedicated connection that LISTENs on the realtime channel and
 * reconnects with backoff (1s → 30s). Messages sent while it was down are lost,
 * so `onReconnect` runs after every reconnect (not the first connect) to let
 * subscribers resync.
 */
export function listenRealtime(handlers: {
  onMessage: (message: RealtimeMessage) => void;
  onReconnect: () => void;
  onError?: (error: unknown) => void;
}): RealtimeListener {
  let client: pg.Client | null = null;
  let closed = false;
  let connectedOnce = false;
  let attempt = 0;
  let timer: NodeJS.Timeout | null = null;
  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => (resolveReady = r));

  const scheduleReconnect = () => {
    if (closed || timer) return;
    const delay = Math.min(30_000, 1000 * 2 ** attempt) * (0.75 + Math.random() * 0.5);
    attempt++;
    timer = setTimeout(() => {
      timer = null;
      void connect();
    }, delay);
    timer.unref();
  };

  const connect = async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL, keepAlive: true });
    client = c;
    c.on("notification", (msg) => {
      if (msg.channel !== REALTIME_CHANNEL || !msg.payload) return;
      try {
        const { u, p } = JSON.parse(msg.payload) as { u: string; p: RealtimeMessage["payload"] };
        handlers.onMessage({ userId: u, payload: p });
      } catch (e) {
        handlers.onError?.(e);
      }
    });
    c.on("error", (e) => {
      handlers.onError?.(e);
      void c.end().catch(() => {});
    });
    // Only the current client may trigger a reconnect, so a late "end" from an
    // old one never opens a second connection.
    const lost = () => {
      if (client !== c) return;
      client = null;
      scheduleReconnect();
    };
    c.on("end", lost);
    try {
      await c.connect();
      await c.query(`LISTEN ${REALTIME_CHANNEL}`);
      attempt = 0;
      if (connectedOnce) handlers.onReconnect();
      connectedOnce = true;
      resolveReady();
    } catch (e) {
      handlers.onError?.(e);
      lost();
      void c.end().catch(() => {});
    }
  };

  void connect();

  return {
    ready,
    close: async () => {
      closed = true;
      if (timer) clearTimeout(timer);
      await client?.end().catch(() => {});
    },
  };
}
