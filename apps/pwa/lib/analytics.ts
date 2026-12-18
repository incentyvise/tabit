import { getPlatform, platformLabel } from "@/lib/platform";

/*
 * Rybbit analytics. Posts to Rybbit's tracking endpoint directly instead of
 * loading its script: the script sends full URLs, and ours carry secrets (invite
 * tokens, signed OAuth parameters) and tab ids. Only route templates
 * ("/tabs/$tabId") and allowlisted query params ever leave the device. Signed-in
 * people are identified by email, with the traits in use-identify-user.ts. Events
 * never carry expense descriptions, amounts, tab names or other people's details.
 * Does nothing unless both env vars are set.
 */
const SCRIPT_URL = import.meta.env.VITE_RYBBIT_SCRIPT_URL;
const SITE_ID = import.meta.env.VITE_RYBBIT_SITE_ID;

const ALLOWED_PARAMS = new Set([
  "ref",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
]);

export type EventProperties = Record<string, string | number | boolean>;
/** Merged into the person's Rybbit profile. Undefined traits are left as they were. */
export type UserTraits = Record<string, string | number | boolean | undefined>;

/** "https://app.rybbit.io/api/script.js" → "https://app.rybbit.io/api/track" */
export function apiEndpoint(scriptUrl: string, name: "track" | "identify"): string | null {
  try {
    const url = new URL(scriptUrl);
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/\/[^/]*$/, `/${name}`);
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

const USER_KEY = "tabit:analyticsEmail";

function readStoredUser(): string | null {
  try {
    return localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
}

function storeUser(email: string | null) {
  try {
    if (email) localStorage.setItem(USER_KEY, email);
    else localStorage.removeItem(USER_KEY);
  } catch {
    // storage unavailable
  }
}

const enabled = Boolean(SCRIPT_URL && SITE_ID);
const endpoint = enabled ? apiEndpoint(SCRIPT_URL!, "track") : null;
const identifyEndpoint = enabled ? apiEndpoint(SCRIPT_URL!, "identify") : null;
let currentRoute: string | null = null;
// From the last visit, so events sent before the session loads are attributed too.
let currentEmail = endpoint ? readStoredUser() : null;
let identifiedEmail: string | null = null;
let sentTraits = "";

function post(url: string, body: Record<string, unknown>) {
  void fetch(url, {
    method: "POST",
    mode: "cors",
    credentials: "omit",
    keepalive: true,
    // Don't hand the page URL over in the Referer header either.
    referrerPolicy: "origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ site_id: SITE_ID, ...body }),
  }).catch(() => {
    // Offline or blocked: analytics must never affect the app.
  });
}

function send(type: "pageview" | "custom_event", extra: Record<string, unknown>) {
  if (!endpoint) return;
  post(endpoint, {
    type,
    hostname: window.location.hostname,
    pathname: currentRoute ?? "/",
    querystring: safeQuery(window.location.search),
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    language: navigator.language,
    referrer: safeReferrer(document.referrer, window.location.origin),
    ...(currentEmail ? { user_id: currentEmail } : {}),
    ...extra,
  });
}

/**
 * Ties this device's events, past and future, to the signed-in user. Sent once
 * per page load, and again when a trait changes.
 */
export function identifyUser(email: string, traits: UserTraits = {}): void {
  if (!identifyEndpoint) return;
  const isNew = email !== identifiedEmail;
  const nextTraits = JSON.stringify(traits);
  if (!isNew && nextTraits === sentTraits) return;
  sentTraits = nextTraits;
  identifiedEmail = email;
  currentEmail = email;
  storeUser(email);
  post(identifyEndpoint, { user_id: email, traits, is_new_identify: isNew });
}

/** Call on sign-out, so the next person on this device isn't counted as this user. */
export function forgetUser(): void {
  if (!endpoint) return;
  identifiedEmail = null;
  currentEmail = null;
  storeUser(null);
}

/** `route` must be a route template, never a real path. */
export function trackPageview(route: string): void {
  if (route === currentRoute) return;
  currentRoute = route;
  send("pageview", {});
}

export function trackEvent(name: string, properties: EventProperties = {}): void {
  if (!endpoint) return;
  send("custom_event", {
    event_name: name,
    properties: JSON.stringify({
      platform: platformLabel(getPlatform()),
      ...properties,
    }),
  });
}
