/// <reference types="vite/client" />

import {
  addPlugins,
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { clientsClaim } from "workbox-core";
import {
  NavigationRoute,
  registerRoute,
  setCatchHandler,
} from "workbox-routing";
import { CacheFirst } from "workbox-strategies";
import type { WorkboxPlugin } from "workbox-core";
import { pokeTitle } from "shared";
import { getLastCheckTime, setLastCheckTime } from "../lib/periodic-sync-store";
import { RpcHttpError, rpcCall } from "../lib/rpc-fetch";
import {
  drainQueue,
  enqueue,
  outcomeForStatus,
  type ActionOutcome,
  type OfflineActionType,
} from "../lib/offline-queue";

declare let self: ServiceWorkerGlobalScope;

if (import.meta.env.DEV) {
  self.__WB_DISABLE_DEV_LOGS = true;
}

const PERIODIC_SYNC_TAG = "check-notifications";
const SYNC_TAG = "sync-notifications";
/** Generous: a suspended app has to wake up before it can answer. */
const NAVIGATE_ANSWER_MS = 5_000;
/** Longest a single file may take while a new build downloads. */
const PRECACHE_FETCH_MS = 60_000;

clientsClaim();

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// A request that never ends (iOS suspends the app mid-download) would keep this
// worker installing forever, and no newer build can start until it's done. Failing
// instead lets the next check try again; files already downloaded are kept.
addPlugins([
  {
    requestWillFetch: async ({ request, event }) => {
      if (event?.type !== "install") return request;
      const controller = new AbortController();
      const limited = new Request(request, { signal: controller.signal });
      // WebKit forgets a request's signal when nothing refers to it, and then the
      // abort does nothing. The timer keeps it (AbortSignal.timeout() wouldn't).
      const { signal } = limited;
      setTimeout(() => {
        if (!signal.aborted) controller.abort();
      }, PRECACHE_FETCH_MS);
      return limited;
    },
  } satisfies WorkboxPlugin,
]);
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// App-shell navigation. Server endpoints that may share the origin (dev proxy,
// health checks) must reach the network instead of getting index.html.
const allowlist = import.meta.env.DEV ? [/^\/$/] : undefined;
const denylist = [
  /^\/api\//,
  /^\/admin(\/|$)/,
  /^\/\.well-known\//,
  /^\/health$/,
  /^\/healthz$/,
  /^\/mcp(\/|$)/,
  /^\/rpc(\/|$)/,
  /^\/export(\/|$)/,
];
const handler = createHandlerBoundToURL("/index.html");
registerRoute(new NavigationRoute(handler, { allowlist, denylist }));

// Fonts are self-hosted. Latin subsets are precached; other unicode-range
// subsets (Cyrillic, Greek, …) are fetched on demand and kept, since their
// hashed filenames never change content.
registerRoute(
  ({ request, url }) =>
    request.destination === "font" && url.origin === self.location.origin,
  new CacheFirst({
    cacheName: "fonts",
    plugins: [
      {
        cacheWillUpdate: async ({ response }) =>
          response.status === 200 ? response : null,
      } satisfies WorkboxPlugin,
    ],
  }),
);

// Only navigations get the offline page; a failed script/font must fail as
// itself (an HTML body would surface as a confusing MIME error).
setCatchHandler(async ({ request }) => {
  if (request.mode !== "navigate") return Response.error();
  return (
    (await caches.match("/offline.html")) ??
    new Response("Offline", { status: 503 })
  );
});

self.addEventListener("push", function (event) {
  const show = (function () {
    if (!event.data) return Promise.resolve();
    let data;
    try {
      data = event.data.json();
    } catch {
      return Promise.resolve();
    }
    const decl = data.notification;
    const title = decl?.title || data.title || "New notification";
    const body =
      decl?.body ||
      data.body ||
      (data.type === "friend_request"
        ? "New friend request"
        : data.type === "tab_invite"
          ? "New tab invite"
          : data.type === "poke"
            ? "Poke them back!"
            : data.type === "payment_reminder"
              ? "Open your tab to settle up."
              : "You have a new notification");
    const url =
      decl?.navigate ||
      data.url ||
      new URL(
        data.type === "tab_invite"
          ? "/tabs"
          : (data.type === "payment_reminder" || data.type === "poke") &&
              typeof data.friendTabId === "string"
            ? `/tabs/${data.friendTabId}`
            : "/friends",
        self.location.origin,
      ).href;
    const tag =
      data.type === "friend_request"
        ? "friend_request"
        : data.type === "tab_invite"
          ? "tab_invite"
          : data.type === "poke"
            ? pokeTag(data.fromUserId)
            : data.type === "payment_reminder"
              ? "payment_reminder"
              : data.type === "new_feature"
                ? "new_feature"
                : "default";

    const actions =
      data.type === "friend_request" || data.type === "tab_invite"
        ? [
            { action: "accept", title: "Accept" },
            { action: "reject", title: "Reject" },
          ]
        : data.type === "poke" && typeof data.fromUserId === "string"
          ? [{ action: "poke_back", title: "Poke back" }]
          : undefined;

    const options: NotificationOptions & {
      renotify?: boolean;
      vibrate?: number[];
    } = {
      body,
      icon: "/icon-192x192.png",
      tag,
      renotify: true,
      vibrate: [200, 100, 200],
      requireInteraction:
        data.type === "friend_request" ||
        data.type === "tab_invite" ||
        data.type === "poke" || data.type === "payment_reminder",
      data: { url, ...data },
      ...(actions && { actions }),
    };
    const shown =
      data.type === "poke"
        ? showPoke(title, options, data)
        : self.registration.showNotification(title, options);
    return shown
      .catch(function (err) {
        console.error("[SW] showNotification failed:", err);
      });
  })();
  event.waitUntil(show);
});

/** One notification per friend who pokes you. */
function pokeTag(fromUserId: unknown): string {
  return `poke_${String(fromUserId)}`;
}

/** Adds the pokes to the friend's notification that is still on the screen. */
async function showPoke(
  title: string,
  options: NotificationOptions,
  poke: { count?: number; fromUserName?: string | null },
): Promise<void> {
  const [shown] = await self.registration
    .getNotifications({ tag: options.tag })
    .catch(() => []);
  const before = shown ? ((shown.data as { count?: number } | null)?.count ?? 1) : 0;
  const count = before + (poke.count ?? 1);
  await self.registration.showNotification(
    before > 0 ? pokeTitle(poke.fromUserName, count) : title,
    { ...options, data: { ...options.data, count } },
  );
}

async function pokeBack(userId: string): Promise<void> {
  try {
    await rpcCall(["friends", "pokePerson"], { userId });
  } catch {
    await showActionFeedback("Couldn’t poke them back", "Open Tab and try again.");
  }
}

const ACTION_PROCEDURES: Record<OfflineActionType, string[]> = {
  accept_friend_request: ["friends", "acceptRequest"],
  reject_friend_request: ["friends", "rejectRequest"],
  accept_tab_invite: ["tabInvites", "acceptRequest"],
  reject_tab_invite: ["tabInvites", "rejectRequest"],
};

/** Open windows still hold the old friends/tabs/requests cache. */
async function announceMembershipChange(): Promise<void> {
  const windows = await self.clients.matchAll({ type: "window" });
  for (const w of windows) w.postMessage({ type: "MEMBERSHIP_CHANGED" });
}

async function runAction(
  type: OfflineActionType,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; outcome: ActionOutcome }> {
  try {
    await rpcCall(ACTION_PROCEDURES[type], payload);
  } catch (err) {
    const status = err instanceof RpcHttpError ? err.status : undefined;
    return { ok: false, outcome: outcomeForStatus(status) };
  }
  await announceMembershipChange();
  return { ok: true, outcome: "done" };
}

function showActionFeedback(title: string, body: string): Promise<void> {
  return self.registration.showNotification(title, {
    body,
    icon: "/icon-192x192.png",
    tag: "action-feedback",
  });
}

async function processSyncQueue(): Promise<void> {
  const left = await drainQueue(async (action) => {
    const { ok, outcome } = await runAction(action.type, action.payload);
    if (!ok && outcome === "done") {
      await showActionFeedback(
        "Couldn't send your response",
        "This request is no longer available.",
      );
    }
    return outcome;
  });
  // Failing the event makes the browser try again later.
  if (left > 0) throw new Error(`${left} queued actions left`);
}

self.addEventListener("sync", (event: Event) => {
  const e = event as ExtendableEvent & { tag: string };
  if (e.tag === SYNC_TAG) e.waitUntil(processSyncQueue());
});

async function processPeriodicSync(): Promise<void> {
  const lastCheck = await getLastCheckTime();
  const since = lastCheck || Date.now() - 24 * 60 * 60 * 1000;

  try {
    const data = await rpcCall<{
      friendRequests?: unknown[];
      tabInvites?: unknown[];
    }>(["notifications", "listMissed"], { since });
    if (!data || typeof data !== "object") return;

    type FriendRequestRow = {
      id: string;
      fromUserName?: string | null;
    };
    type TabInviteRow = {
      id: string;
      fromUserName?: string | null;
      tabName?: string;
    };

    const friendRequests =
      ((data as { friendRequests?: FriendRequestRow[] }).friendRequests ??
        []) as FriendRequestRow[];
    const tabInvites =
      ((data as { tabInvites?: TabInviteRow[] }).tabInvites ?? []) as TabInviteRow[];

    for (const r of friendRequests) {
      await self.registration.showNotification("New friend request", {
        body: r.fromUserName
          ? `${r.fromUserName} wants to be your friend`
          : "Someone wants to be your friend",
        icon: "/icon-192x192.png",
        tag: `friend_request_${r.id}`,
        data: {
          url: new URL("/friends", self.location.origin).href,
          type: "friend_request",
          requestId: r.id,
        },
      });
    }

    for (const r of tabInvites) {
      await self.registration.showNotification("Tab invite", {
        body: r.fromUserName
          ? `${r.fromUserName} invited you to ${r.tabName}`
          : `You were invited to ${r.tabName}`,
        icon: "/icon-192x192.png",
        tag: `tab_invite_${r.id}`,
        data: {
          url: new URL("/tabs", self.location.origin).href,
          type: "tab_invite",
          requestId: r.id,
        },
      });
    }

    await setLastCheckTime(Date.now());
  } catch {
    // Ignore fetch errors
  }
}

self.addEventListener("periodicsync", (event: Event) => {
  const e = event as ExtendableEvent & { tag: string };
  if (e.tag === PERIODIC_SYNC_TAG) {
    e.waitUntil(processPeriodicSync());
  }
});

/**
 * Show `targetUrl` in the app. An open window is asked to go there itself: a
 * reload would lose a half-filled form (src/lib/notification-navigation.ts).
 */
async function openInApp(targetUrl: string): Promise<void> {
  const windows = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  const client = windows[0];
  if (!client) {
    await self.clients.openWindow(targetUrl);
    return;
  }
  const answered = new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve(true);
    setTimeout(() => resolve(false), NAVIGATE_ANSWER_MS);
    client.postMessage({ type: "NAVIGATE", url: targetUrl }, [channel.port2]);
  });
  await client.focus().catch(() => undefined);
  if (await answered) return;
  // A page too broken or too old to answer. Uncontrolled ones can't be navigated.
  await client
    .navigate(targetUrl)
    .catch(() => self.clients.openWindow(targetUrl));
}

function notificationUrl(data: { url?: unknown }): string {
  const url = typeof data.url === "string" ? data.url : "/friends";
  return new URL(url, self.location.origin).href;
}

/** Accept or reject from the notification itself, now or when back online. */
async function respondToRequest(
  kind: "friend_request" | "tab_invite",
  action: "accept" | "reject",
  requestId: string,
): Promise<void> {
  const type: OfflineActionType = `${action}_${kind}`;
  const { ok, outcome } = await runAction(type, { requestId });
  if (ok) {
    await showActionFeedback(
      action === "accept" ? "Request accepted" : "Request rejected",
      "Done.",
    );
    return;
  }
  if (outcome === "done") {
    await showActionFeedback(
      "Couldn't send your response",
      "This request is no longer available.",
    );
    return;
  }
  await enqueue({ type, payload: { requestId } });
  // Without Background Sync the app sends it when it's next opened.
  if ("sync" in self.registration) {
    await (
      self.registration as ServiceWorkerRegistration & {
        sync: { register: (tag: string) => Promise<void> };
      }
    ).sync
      .register(SYNC_TAG)
      .catch(() => undefined);
  }
  await showActionFeedback(
    "Response saved",
    "It will be sent when you're back online.",
  );
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data ?? {};
  const { action } = event;
  const targetUrl = notificationUrl(data);

  if (
    typeof data.requestId === "string" &&
    (action === "accept" || action === "reject") &&
    (data.type === "friend_request" || data.type === "tab_invite")
  ) {
    event.waitUntil(
      Promise.all([
        respondToRequest(data.type, action, data.requestId),
        // Right away: browsers only allow opening a window shortly after the tap.
        openInApp(targetUrl),
      ]),
    );
    return;
  }
  if (action === "poke_back" && typeof data.fromUserId === "string") {
    event.waitUntil(pokeBack(data.fromUserId));
    return;
  }
  event.waitUntil(openInApp(targetUrl));
});

/** The browser replaced or dropped this device's subscription. */
self.addEventListener("pushsubscriptionchange", (event: Event) => {
  const e = event as ExtendableEvent & {
    oldSubscription?: PushSubscription | null;
    newSubscription?: PushSubscription | null;
  };
  e.waitUntil(
    (async () => {
      const applicationServerKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
      if (!applicationServerKey) return;
      const subscription =
        e.newSubscription ??
        (await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        }));
      const { endpoint, keys } = subscription.toJSON();
      await rpcCall(["push", "subscribe"], { endpoint, keys });
      if (e.oldSubscription && e.oldSubscription.endpoint !== endpoint) {
        await rpcCall(["push", "unsubscribe"], {
          endpoint: e.oldSubscription.endpoint,
        });
      }
    })().catch((err: unknown) => {
      // Offline or signed out: the app registers it again when it's next opened.
      console.error("[SW] push resubscription failed:", err);
    }),
  );
});
