import { getPlatform, platformLabel } from "@/lib/platform";

/*
 * Rybbit analytics. Posts to Rybbit's tracking endpoint directly instead of
 * loading its script: the script sends full URLs, and ours carry secrets (invite
 * tokens, signed OAuth parameters) and tab ids. Only route templates
 * ("/tabs/$tabId") and allowlisted query params ever leave the device. No user
 * id, name or email is sent. Does nothing unless both env vars are set.
 */
const SCRIPT_URL = import.meta.env.NEXT_PUBLIC_RYBBIT_SCRIPT_URL;
const SITE_ID = import.meta.env.NEXT_PUBLIC_PWA_RYBBIT_SITE_ID;

const ALLOWED_PARAMS = new Set([
  "ref",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
]);

export type EventProperties = Record<string, string | number | boolean>;

/** "https://app.rybbit.io/api/script.js" → "https://app.rybbit.io/api/track" */
export function trackEndpoint(scriptUrl: string): string | null {
  try {
    const url = new URL(scriptUrl);
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/\/[^/]*$/, "/track");
    return url.href;
  } catch {
    return null;
  }
}

export function safeQuery(search: string): string {
  const kept = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(search)) {
    if (ALLOWED_PARAMS.has(key)) kept.append(key, value.slice(0, 100));
  }
  const query = kept.toString();
  return query ? `?${query}` : "";
}

/** Origin only, and only for other sites. */
export function safeReferrer(referrer: string, ownOrigin: string): string {
  try {
    const { origin } = new URL(referrer);
    return origin === ownOrigin || origin === "null" ? "" : `${origin}/`;
  } catch {
    return "";
  }
}

const endpoint = SCRIPT_URL && SITE_ID ? trackEndpoint(SCRIPT_URL) : null;
let currentRoute: string | null = null;

function send(type: "pageview" | "custom_event", extra: Record<string, unknown>) {
  if (!endpoint) return;
  void fetch(endpoint, {
    method: "POST",
    mode: "cors",
    credentials: "omit",
    keepalive: true,
    // Don't hand the page URL over in the Referer header either.
    referrerPolicy: "origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      type,
      site_id: SITE_ID,
      hostname: window.location.hostname,
      pathname: currentRoute ?? "/",
      querystring: safeQuery(window.location.search),
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      language: navigator.language,
      referrer: safeReferrer(document.referrer, window.location.origin),
      ...extra,
    }),
  }).catch(() => {
    // Offline or blocked: analytics must never affect the app.
  });
}

/** `route` must be a route template, never a real path. */
export function trackPageview(route: string): void {
  if (route === currentRoute) return;
  currentRoute = route;
  send("pageview", {});
}

export function trackEvent(name: string, properties: EventProperties = {}): void {
  send("custom_event", {
    event_name: name,
    properties: JSON.stringify({
      platform: platformLabel(getPlatform()),
      ...properties,
    }),
  });
}
