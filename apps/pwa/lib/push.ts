import { useCallback, useEffect, useState } from "react";
import { trackEvent } from "@/lib/analytics";
import { api } from "@/lib/api-client";
import { getPlatform } from "@/lib/platform";

/**
 * - `unsupported`: this browser can't receive push (on iPhone: until installed)
 * - `blocked`: the user denied permission; only browser settings can undo it
 */
export type PushStatus =
  | "checking"
  | "unsupported"
  | "blocked"
  | "off"
  | "on";

const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;

function isPushSupported(): boolean {
  return (
    !!vapidKey &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    !getPlatform().inApp
  );
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!isPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission === "default") return "off";
  // `ready` never settles without a service worker, so don't wait on it here.
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ? "on" : "off";
}

/** Asks for permission and subscribes. Must be called from a tap. */
export async function enablePush(): Promise<PushStatus> {
  if (!isPushSupported() || !vapidKey) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "blocked";
  if (permission !== "granted") return "off";

  const reg = await navigator.serviceWorker.ready;
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: vapidKey,
    }));
  const result = await api.push.subscribe(subscription.toJSON());
  if (!result.success) throw new Error(result.error);
  trackEvent("notifications_enabled");
  return "on";
}

export function usePushStatus(): [PushStatus, (status: PushStatus) => void] {
  const [status, setStatus] = useState<PushStatus>("checking");
  useEffect(() => {
    let cancelled = false;
    getPushStatus()
      .catch((): PushStatus => "unsupported")
      .then((next) => {
        if (!cancelled) setStatus(next);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return [status, useCallback((next: PushStatus) => setStatus(next), [])];
}
