import { trackEvent } from "@/lib/analytics";
import { useSyncExternalStore } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Chromium fires `beforeinstallprompt` once, soon after load and long before the
 * install step is on screen, so it has to be captured at startup.
 */
export function captureInstallPrompt(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    trackEvent("app_installed");
    notify();
  });
}

/** Whether the browser's own install dialog can be opened right now. */
export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(subscribe, () => deferred !== null);
}

/** Installed during this visit (this page may still be a browser tab). */
export function useJustInstalled(): boolean {
  return useSyncExternalStore(subscribe, () => installed);
}

/** Opens the browser's install dialog. Must be called from a tap. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  // The event can only be used once.
  const event = deferred;
  deferred = null;
  const { outcome } = await event.prompt();
  notify();
  return outcome === "accepted";
}
