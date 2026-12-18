import { toast } from "sonner";
import { api } from "./api";
import { invalidateMembership } from "./queries";
import { queryClient } from "@/src/lib/query-client";
import {
  drainQueue,
  outcomeForStatus,
  type ActionOutcome,
  type OfflineAction,
} from "./offline-queue";

type CallResult =
  | { success: true }
  | { success: false; error: string; status?: number };

const LABELS: Record<OfflineAction["type"], string> = {
  accept_friend_request: "Could not accept friend request",
  reject_friend_request: "Could not reject friend request",
  accept_tab_invite: "Could not accept tab invite",
  reject_tab_invite: "Could not reject tab invite",
};

function run(action: OfflineAction): Promise<CallResult> {
  const requestId = action.payload.requestId as string;
  switch (action.type) {
    case "accept_friend_request":
      return api.friends.acceptRequest(requestId);
    case "reject_friend_request":
      return api.friends.rejectRequest(requestId);
    case "accept_tab_invite":
      return api.tabInvites.acceptRequest(requestId);
    case "reject_tab_invite":
      return api.tabInvites.rejectRequest(requestId);
  }
}

async function processAction(action: OfflineAction): Promise<ActionOutcome> {
  const result = await run(action);
  if (result.success) return "done";
  const outcome = outcomeForStatus(result.status);
  if (outcome === "done") toast.error(result.error || LABELS[action.type]);
  return outcome;
}

let inFlight: Promise<unknown> | null = null;

/** Single-flight: `online` and becoming visible can fire together. */
export function processOfflineQueue(): void {
  if (!navigator.onLine) return;
  inFlight ??= drainQueue(processAction)
    .catch((err: unknown) => {
      console.error("Could not process the offline queue:", err);
    })
    .finally(() => {
      inFlight = null;
    });
}

export function registerOfflineSyncListeners(): () => void {
  if (typeof window === "undefined") return () => {};

  // Safari has no Background Sync, so opening the app has to be enough.
  processOfflineQueue();
  const onVisible = () => {
    if (document.visibilityState === "visible") processOfflineQueue();
  };
  const onMessage = (event: MessageEvent) => {
    // A push-notification action (accept/reject) ran in the service worker.
    if (event.data?.type === "MEMBERSHIP_CHANGED") {
      void invalidateMembership(queryClient);
    }
  };
  window.addEventListener("online", processOfflineQueue);
  document.addEventListener("visibilitychange", onVisible);
  navigator.serviceWorker?.addEventListener("message", onMessage);
  return () => {
    window.removeEventListener("online", processOfflineQueue);
    document.removeEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.removeEventListener("message", onMessage);
  };
}
