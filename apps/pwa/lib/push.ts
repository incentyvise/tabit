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

function subscribe(reg: ServiceWorkerRegistration): Promise<PushSubscription> {
  return reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: vapidKey,
  });
}

async function register(subscription: PushSubscription): Promise<void> {
  const result = await api.push.subscribe(subscription.toJSON());
  if (!result.success) throw new Error(result.error);
}

/** Subscriptions are tied to the server's key; with another one, sending fails. */
function usesCurrentKey(subscription: PushSubscription): boolean {
  const key = subscription.options?.applicationServerKey;
  if (!key) return true;
  const base64Url = btoa(String.fromCharCode(...new Uint8Array(key)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return base64Url === vapidKey?.replace(/=+$/, "");
}

/** One window at a time, or two would replace each other's subscription. */
async function exclusively(run: () => Promise<void>): Promise<void> {
  if (navigator.locks) await navigator.locks.request("tabit-push-subscription", run);
  else await run();
}

async function replaceSubscription(
  reg: ServiceWorkerRegistration,
  old: PushSubscription | null,
): Promise<void> {
  if (old) {
    await api.push.unsubscribe(old.endpoint);
    await old.unsubscribe();
  }
  await register(await subscribe(reg));
}

/** Asks for permission and subscribes. Must be called from a tap. */
export async function enablePush(): Promise<PushStatus> {
  if (!isPushSupported()) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "blocked";
  if (permission !== "granted") return "off";
  await syncPush();
  trackEvent("notifications_enabled");
  return "on";
}

/**
 * Makes the server's idea of this device match the browser's. Run on every
 * launch: browsers drop and replace subscriptions without telling anyone, and
 * Safari has no event for it. Does nothing without permission.
 */
export async function syncPush(): Promise<void> {
  if (!isPushSupported() || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.ready;
  await exclusively(async () => {
    const existing = await reg.pushManager.getSubscription();
    if (existing && usesCurrentKey(existing)) await register(existing);
    else await replaceSubscription(reg, existing);
  });
}

/**
 * Replaces this device's subscription after the push service rejected it. With
 * `rejected` endpoints, only if this device's is one of them.
 */
export async function repairPush(rejected?: string[]): Promise<void> {
  if (!isPushSupported() || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.ready;
  await exclusively(async () => {
    const existing = await reg.pushManager.getSubscription();
    if (rejected && existing && !rejected.includes(existing.endpoint)) return;
    await replaceSubscription(reg, existing);
  });
}

/** Before signing out: this device must not get the old account's notifications. */
export async function disconnectPush(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const subscription = await reg?.pushManager?.getSubscription();
  if (!subscription) return;
  // Either is enough to stop them, so one failing must not skip the other.
  await Promise.allSettled([
    api.push.unsubscribe(subscription.endpoint),
    subscription.unsubscribe(),
  ]);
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
