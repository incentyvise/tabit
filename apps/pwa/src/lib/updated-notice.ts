const BUILD_KEY = "tab:build";

/**
 * The build this page runs: the hashed files its index.html loads, and the import
 * map naming the rest. Any change to the app changes one of them.
 */
export function readBuild(): string {
  const importMap = document.querySelector("script[type=importmap]")?.textContent;
  const files = [
    ...document.querySelectorAll<HTMLElement>(
      "script[type=module][src], link[rel=stylesheet][href]",
    ),
  ].map((el) => el.getAttribute("src") ?? el.getAttribute("href"));
  return [...files, importMap ?? ""].join(" ");
}

// Read at startup: lazy screens add their own stylesheets later.
// Constant in development, where the URLs change with every edit.
const build = import.meta.env.DEV ? "dev" : readBuild();

/**
 * Calls `notify` once when this device last ran another build. Comparing builds,
 * rather than noting the reload in sw-update.ts, also covers updates that need
 * no reload: the new worker takes over while the app is closed.
 *
 * Updates often reload the app in the background, so it waits until the app is
 * on screen. Returns a cleanup function.
 */
export function onAppUpdated(notify: () => void, current = build): () => void {
  function check() {
    if (document.visibilityState === "hidden") return;
    stop();
    try {
      const last = localStorage.getItem(BUILD_KEY);
      if (last === current) return;
      localStorage.setItem(BUILD_KEY, current);
      // Nothing saved: a new device, not an update.
      if (last !== null) notify();
    } catch {
      // Storage is blocked: there's no telling builds apart.
    }
  }
  const stop = () => document.removeEventListener("visibilitychange", check);
  document.addEventListener("visibilitychange", check);
  check();
  return stop;
}
