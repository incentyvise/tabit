import { ORPCError } from "@orpc/client";
import type { NotificationPayload } from "models";
import { orpcClient } from "./orpc-client";

/**
 * Live notifications over the api's `realtime.subscribe` event stream (SSE via
 * oRPC). One stream per page; reconnects with backoff, and right away when the
 * page comes back online or into view.
 */

export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting";

/** Notifications plus control events (see `RealtimeControl` in packages/queue). */
export type RealtimePayload =
  | NotificationPayload
  | { type: "resync" }
  | { type: "push_resubscription_required"; endpoints: string[] }
  | { type: "picture_changed"; userId: string };

type NotificationListener = (payload: RealtimePayload) => void;
type StateListener = (state: ConnectionState) => void;

const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 30_000;

function isUnauthorized(error: unknown): boolean {
  return error instanceof ORPCError && error.code === "UNAUTHORIZED";
}

class RealtimeManager {
  private state: ConnectionState = "disconnected";
  private notificationListeners = new Set<NotificationListener>();
  private stateListeners = new Set<StateListener>();
  private controller: AbortController | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private wake: (() => void) | null = null;

  getState(): ConnectionState {
    return this.state;
  }

  addNotificationListener(listener: NotificationListener): () => void {
    this.notificationListeners.add(listener);
    return () => this.notificationListeners.delete(listener);
  }

  addStateListener(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => this.stateListeners.delete(listener);
  }

  private setState(newState: ConnectionState): void {
    if (this.state === newState) return;
    this.state = newState;
    this.stateListeners.forEach((l) => l(newState));
  }

  private emitNotification(payload: RealtimePayload): void {
    this.notificationListeners.forEach((l) => l(payload));
  }

  /** Skips the backoff wait when the page is back online or visible. */
  readonly retryNow = () => {
    if (document.visibilityState === "hidden") return;
    this.wake?.();
  };

  connect(): void {
    if (typeof window === "undefined") return;
    if (this.controller) return;

    const controller = new AbortController();
    this.controller = controller;
    this.attempt = 0;
    this.setState("connecting");
    window.addEventListener("online", this.retryNow);
    document.addEventListener("visibilitychange", this.retryNow);
    void this.run(controller.signal);
  }

  private async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      try {
        const events = await orpcClient.realtime.subscribe(undefined, { signal });
        for await (const event of events) {
          if (event.type === "ready") {
            this.attempt = 0;
            this.setState("connected");
            continue;
          }
          this.emitNotification(event as RealtimePayload);
        }
      } catch (error) {
        if (signal.aborted) return;
        if (isUnauthorized(error)) {
          // Signed out: the auth layer takes over; reconnecting would only fail again.
          this.setState("disconnected");
          return;
        }
      }
      if (signal.aborted) return;
      // The stream ended (server restart, network change, proxy timeout): retry.
      this.setState("reconnecting");
      await this.backoff(signal);
    }
  }

  private backoff(signal: AbortSignal): Promise<void> {
    const delay = Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** this.attempt) * (0.75 + Math.random() * 0.5);
    this.attempt++;
    return new Promise((resolve) => {
      const done = () => {
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = null;
        this.wake = null;
        signal.removeEventListener("abort", done);
        resolve();
      };
      this.retryTimer = setTimeout(done, delay);
      this.wake = done;
      signal.addEventListener("abort", done, { once: true });
    });
  }

  disconnect(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.retryNow);
      document.removeEventListener("visibilitychange", this.retryNow);
    }
    this.controller?.abort();
    this.controller = null;
    this.setState("disconnected");
  }
}

export const realtimeManager = new RealtimeManager();
