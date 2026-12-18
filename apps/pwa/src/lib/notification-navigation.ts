import { create } from "zustand";
import { safeInternalPath } from "@/lib/navigation";
import { hasUnsavedWork } from "@/lib/update-guard";

/** Where a tapped notification wants to go, waiting for the user to agree. */
export const usePendingNavigation = create<{ href: string | null }>(() => ({
  href: null,
}));

/**
 * Opens tapped push notifications without reloading the app (see `openInApp` in
 * src/sw.ts). Asks first when leaving the screen would lose something.
 */
export function initNotificationNavigation(navigate: (href: string) => void): void {
  navigator.serviceWorker?.addEventListener("message", (event: MessageEvent) => {
    if (event.data?.type !== "NAVIGATE") return;
    event.ports[0]?.postMessage("ok");
    const url = new URL(event.data.url, window.location.origin);
    if (url.origin !== window.location.origin) return;
    const href = safeInternalPath(url.pathname + url.search + url.hash, "/tabs");
    if (hasUnsavedWork()) usePendingNavigation.setState({ href });
    else navigate(href);
  });
}
