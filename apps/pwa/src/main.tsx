import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/gabarito/wght.css";
import "./globals.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { queryClient } from "./lib/query-client";
import { routeTree } from "./routeTree.gen";
import { initServiceWorker } from "./lib/sw-update";
import { initNotificationNavigation } from "./lib/notification-navigation";
import { initCacheSync } from "./lib/cache-sync";
import { captureInstallPrompt } from "@/lib/install-prompt";
import { trackPageview } from "@/lib/analytics";

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  // The document never scrolls (body is overflow:hidden); the app shell's
  // <main> does. Reset it on push navigation and restore it on back/forward.
  scrollRestoration: true,
  scrollToTopSelectors: ['[data-scroll-restoration-id="app-main"]'],
  // Short cross-fade between screens where supported (see globals.css);
  // skipped for users who prefer reduced motion.
  defaultViewTransition:
    typeof window === "undefined" ||
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
});

captureInstallPrompt();

// The system already animated an edge swipe, and a sheet animates itself.
window.addEventListener(
  "popstate",
  (event) => {
    const before = router.latestLocation.state.sheets?.length ?? 0;
    const after =
      (event.state as { sheets?: string[] } | null)?.sheets?.length ?? 0;
    if (event.hasUAVisualTransition || before !== after) {
      router.shouldViewTransition = false;
    }
  },
  { capture: true },
);

router.subscribe("onResolved", ({ hrefChanged }) => {
  // Opening or closing a sheet adds a history entry but isn't a new page.
  if (!hrefChanged) return;
  // Route template ("/tabs/$tabId"), so ids never reach analytics.
  trackPageview(router.state.matches.at(-1)?.fullPath ?? "/");
});

// Every successful API write refreshes the cached data it affects.
initCacheSync(queryClient);

// Registered before React renders so update checks also run on login/invite
// pages, and every screen change doubles as an update check.
initServiceWorker({
  onNavigation: (listener) => {
    router.subscribe("onResolved", ({ hrefChanged }) => {
      if (hrefChanged) listener();
    });
  },
});

initNotificationNavigation((href) => void router.navigate({ href }));

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface HistoryState {
    /** Ids of the open sheets, bottom one first (see components/sheet.tsx). */
    sheets?: string[];
  }
}

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found");

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
