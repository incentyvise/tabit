import "@fontsource-variable/inter/wght.css";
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

router.subscribe("onResolved", () => {
  // Route template ("/tabs/$tabId"), so ids never reach analytics.
  trackPageview(router.state.matches.at(-1)?.fullPath ?? "/");
});

// Every successful API write refreshes the cached data it affects.
initCacheSync(queryClient);

// Registered before React renders so update checks also run on login/invite
// pages, and every screen change doubles as an update check.
initServiceWorker({
  onNavigation: (listener) => {
    router.subscribe("onResolved", listener);
  },
});

initNotificationNavigation((href) => void router.navigate({ href }));

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found");

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
