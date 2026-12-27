import { hasUnsavedWork, trackUserInput } from "@/lib/update-guard";

/**
 * Service worker lifecycle for the whole app (one registration, started from
 * main.tsx — not tied to any route or React tree).
 *
 * Updates need nothing from the user. A new build downloads in the background
 * and waits; it is applied, with a reload, at the first moment nobody would
 * notice:
 * - right after the app is opened or resumed, before the user touches it
 * - when the app goes to the background
 * - when moving to another screen (for windows that are never hidden)
 * and never while a reload would lose something (lib/update-guard.ts).
 *
 * Invariants:
 * - When a new worker takes over a page from an older build, the page reloads
 *   at its next such moment. Until then its old chunks still load: the API
 *   keeps them for a while (retainAssets in apps/api/src/static.ts).
 * - Updates are found quickly even in iOS home-screen apps, which are resumed
 *   (not relaunched) and whose timers freeze in the background.
 * - A stale page that fails to load a code chunk heals itself with at most one
 *   reload.
 */

const CHECK_THROTTLE_MS = 60_000;
const CHECK_INTERVAL_MS = 30 * 60_000;
/** How long after opening or resuming a reload still looks like part of it. */
const OPENING_MS = 5_000;
/**
 * How long a takeover we asked for may take and still be expected. It can be
 * much later: the old worker has to finish its pending events first.
 */
const TAKEOVER_MS = 5_000;
/**
 * How long after loading to leave the workers alone. Asking for a takeover in
 * the middle of startup can leave Chrome stuck with the new worker waiting, and
 * asking again doesn't free it.
 */
const SETTLE_MS = 1_000;
const RECOVERY_KEY = "tab:stale-build-recovery-at";
const RECOVERY_COOLDOWN_MS = 30_000;

// vite-plugin-pwa serves the worker under another name in development.
const SW_URL = import.meta.env.DEV ? "/dev-sw.js?dev-sw" : "/sw.js";
const SW_TYPE: WorkerType = import.meta.env.DEV ? "module" : "classic";

let registration: ServiceWorkerRegistration | undefined;
let lastCheckAt = 0;
let started = false;
let reloading = false;
let reload = () => window.location.reload();

/** When the app was last opened or resumed, and whether it was used since. */
let shownAt = 0;
let touched = false;
/** Startup is over, so a takeover can be asked for. */
let settled = false;
/** When this page last asked the waiting worker to take over. */
let askedAt = -Infinity;
/** A newer worker controls this page: only a reload is missing. */
let outdated = false;
/** The page is broken without the new build, so don't wait for a good moment. */
let recovering = false;

function reloadOnce() {
  if (reloading) return;
  reloading = true;
  reload();
}

function isUnnoticeable(): boolean {
  if (document.visibilityState === "hidden") return true;
  return !touched && Date.now() - shownAt < OPENING_MS;
}

/** A toast would vanish with the reload ("Expense added", with its Edit button). */
function isShowingToast(): boolean {
  return document.querySelector("[data-sonner-toast]") !== null;
}

function activateWaiting(waiting: ServiceWorker) {
  // The controllerchange listener reloads. Reloading any earlier would load the
  // old shell under the new worker.
  waiting.postMessage({ type: "SKIP_WAITING" });
}

function applyUpdateIfSafe() {
  if (hasUnsavedWork()) return;
  if (outdated) {
    reloadOnce();
    return;
  }
  const waiting = registration?.waiting;
  if (!waiting || !settled || isTakingOver()) return;
  askedAt = Date.now();
  activateWaiting(waiting);
}

function isTakingOver(): boolean {
  return Date.now() - askedAt < TAKEOVER_MS;
}

function applyUpdateIfUnnoticeable() {
  if (isUnnoticeable()) applyUpdateIfSafe();
}

/** Ask the browser to re-fetch sw.js (byte-compared; no-op when unchanged). */
async function checkForUpdate({ force = false } = {}): Promise<void> {
  const reg = registration;
  if (!reg || !navigator.onLine || reg.installing) return;
  // Leave the workers alone during a takeover; the reload after it checks again.
  if (reg.waiting && isTakingOver()) return;
  const now = Date.now();
  if (!force && now - lastCheckAt < CHECK_THROTTLE_MS) return;
  lastCheckAt = now;
  try {
    // Also while a build is waiting: a newer one replaces it, so two deploys in
    // a row are still one reload.
    await reg.update();
  } catch {
    // Offline / server unreachable: try again on the next trigger.
  }
}

function waitForInstalled(sw: ServiceWorker, timeoutMs: number) {
  return new Promise<void>((resolve) => {
    if (sw.state !== "installing") return resolve();
    const timer = window.setTimeout(resolve, timeoutMs);
    sw.addEventListener("statechange", function onChange() {
      if (sw.state === "installing") return;
      sw.removeEventListener("statechange", onChange);
      window.clearTimeout(timer);
      resolve();
    });
  });
}

function recoveryOnCooldown(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RECOVERY_KEY) ?? 0);
    return Date.now() - last < RECOVERY_COOLDOWN_MS;
  } catch {
    return false;
  }
}

/**
 * The running build is out of date (missing chunk, unknown route). Activate the
 * newest build if the server has one, then reload — at most once per cooldown
 * so a genuinely broken deploy cannot cause a reload loop.
 *
 * Returns false when recovery was already attempted recently.
 */
export async function recoverFromStaleBuild({
  onlyIfNewer = false,
}: { onlyIfNewer?: boolean } = {}): Promise<boolean> {
  if (recoveryOnCooldown()) return false;

  // Early in startup registration may not have resolved yet; an installed app
  // already has one we can use.
  const reg =
    registration ??
    (await navigator.serviceWorker?.getRegistration().catch(() => undefined));
  registration ??= reg;
  if (reg) {
    if (!reg.waiting) await checkForUpdate({ force: true });
    if (reg.installing) await waitForInstalled(reg.installing, 15_000);
  }
  const waiting = reg?.waiting;
  if (onlyIfNewer && !waiting && !outdated) return false;

  try {
    sessionStorage.setItem(RECOVERY_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  if (waiting) {
    recovering = true;
    activateWaiting(waiting);
  } else {
    reloadOnce();
  }
  return true;
}

async function startupSettled(): Promise<void> {
  if (document.readyState !== "complete") {
    await new Promise((resolve) => {
      window.addEventListener("load", resolve, { once: true });
    });
  }
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
}

/** Try to apply each build as soon as it has downloaded. */
function watchForNewBuilds(reg: ServiceWorkerRegistration) {
  reg.addEventListener("updatefound", () => {
    const sw = reg.installing;
    sw?.addEventListener("statechange", () => {
      if (sw.state === "installed") applyUpdateIfUnnoticeable();
    });
  });
}

export function initServiceWorker(options: {
  onNavigation: (listener: () => void) => void;
  /** Replaceable in tests. */
  reload?: () => void;
}): void {
  if (started || typeof window === "undefined") return;
  started = true;
  if (options.reload) reload = options.reload;

  // Chunk/dynamic-import failures from Vite's preload helper (stale build).
  // On cooldown, let the error propagate so the router shows its error UI
  // instead of reloading forever.
  window.addEventListener("vite:preloadError", (event) => {
    if (recoveryOnCooldown()) return;
    event.preventDefault();
    void recoverFromStaleBuild();
  });

  if (!("serviceWorker" in navigator)) return;

  shownAt = Date.now();
  trackUserInput();
  const markTouched = () => {
    touched = true;
  };
  window.addEventListener("pointerdown", markTouched, { capture: true, passive: true });
  window.addEventListener("keydown", markTouched, { capture: true, passive: true });

  let hadWorker = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const isUpdate = hadWorker;
    hadWorker = true;
    // First install (clientsClaim) on a fresh page: same build, no reload.
    if (!isUpdate) return;
    outdated = true;
    if (recovering) reloadOnce();
    else if (isTakingOver()) applyUpdateIfSafe();
    // Late, or asked for by another window: this one may be in use by now.
    else applyUpdateIfUnnoticeable();
  });

  navigator.serviceWorker
    .register(SW_URL, { scope: "/", type: SW_TYPE, updateViaCache: "none" })
    .then(async (reg) => {
      registration = reg;
      // A hard refresh has no controller, but isn't a first install.
      if (reg.active) hadWorker = true;
      watchForNewBuilds(reg);
      await startupSettled();
      settled = true;
      applyUpdateIfUnnoticeable();
      void checkForUpdate({ force: true });
    })
    .catch((err: unknown) => {
      console.error("Service worker registration failed:", err);
    });

  const check = () => void checkForUpdate();
  const onShown = () => {
    shownAt = Date.now();
    touched = false;
    applyUpdateIfUnnoticeable();
    check();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") onShown();
    else applyUpdateIfUnnoticeable();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) onShown();
    else check();
  });
  window.addEventListener("focus", check);
  window.addEventListener("online", check);
  window.setInterval(check, CHECK_INTERVAL_MS);
  options.onNavigation(() => {
    if (!isShowingToast()) applyUpdateIfSafe();
    check();
  });
}

export type UpdateStatus = "downloading" | "ready" | null;

/** Whether a newer build is on its way, for the You screen. */
export async function getUpdateStatus(): Promise<UpdateStatus> {
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  // Without an active worker this is the first install, not an update.
  if (!reg?.active) return null;
  if (reg.installing) return "downloading";
  return reg.waiting ? "ready" : null;
}

/**
 * Ask the browser not to evict the offline cache. Safari and Chromium grant it
 * silently for installed apps; skipped in a regular browser tab (Firefox would
 * prompt).
 */
export async function requestPersistentStorage(): Promise<void> {
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!standalone || !navigator.storage?.persist) return;
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // unsupported / denied
  }
}
