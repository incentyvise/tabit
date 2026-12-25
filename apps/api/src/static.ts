import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { compress } from "hono/compress";
import { getMimeType } from "hono/utils/mime";
import { getApiBaseUrl, getLegacyApiUrl } from "auth";
import { log } from "./lib/logger.js";

/**
 * Serves the PWA at / and the admin at /admin, with the cache rules the old
 * nginx containers had. Mounted after every API route, so it only ever sees
 * requests nothing else matched.
 */

const NO_CACHE = "no-cache, no-store, must-revalidate";
const IMMUTABLE = "public, max-age=31536000, immutable";
const SHORT_CACHE = "public, max-age=86400";

/** Always fetched fresh, so a deploy reaches users on their next load. */
const ALWAYS_FRESH = new Set(["/index.html", "/sw.js", "/manifest.webmanifest"]);

/** API paths never get an SPA shell: a missing route there is a real 404. */
const API_PREFIXES = ["/api", "/.well-known", "/health", "/mcp", "/rpc", "/export"];

const isApiPath = (p: string) =>
  API_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));

export type SpaConfig = {
  /** The built `dist` folder. */
  root: string;
  /** URL prefix, "" for the PWA. */
  base: string;
  frameOptions: "SAMEORIGIN" | "DENY";
  referrerPolicy: string;
  /** Chunks from earlier deploys, tried when an `/assets/*` file is missing. */
  retainedDir?: string;
};

export type StaticConfig = {
  spas: SpaConfig[];
  /** The app's public origin, where other hosts send page loads. */
  appOrigin?: string;
  /** Hosts that serve no frontend (api.tabit.in): pages redirect to `appOrigin`. */
  legacyHosts?: string[];
  /** Hosts that serve only the admin (admin.tabit.in): other pages redirect to /admin/. */
  adminHosts?: string[];
};

function hostOf(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

function defaultDir(envName: string, relative: string): string {
  const fromEnv = process.env[envName];
  if (fromEnv) return path.resolve(fromEnv);
  // src/static.ts and dist/index.js both sit one level under apps/api.
  return fileURLToPath(new URL(relative, import.meta.url));
}

export function defaultStaticConfig(): StaticConfig {
  const appOrigin = getApiBaseUrl();
  const appHost = hostOf(appOrigin);
  const legacy = hostOf(getLegacyApiUrl());
  const admin = hostOf(process.env.ADMIN_URL);
  return {
    appOrigin,
    legacyHosts: legacy ? [legacy] : [],
    // admin.tabit.in keeps serving the admin until the cutoff: on app.tabit.in, a
    // service worker from an older PWA build answers /admin with the PWA.
    adminHosts: admin && admin !== appHost ? [admin] : [],
    spas: [
      {
        root: defaultDir("ADMIN_DIST_DIR", "../../admin/dist"),
        base: "/admin",
        frameOptions: "DENY",
        referrerPolicy: "same-origin",
      },
      {
        root: defaultDir("PWA_DIST_DIR", "../../pwa/dist"),
        base: "",
        frameOptions: "SAMEORIGIN",
        referrerPolicy: "strict-origin-when-cross-origin",
        retainedDir: process.env.RETAINED_ASSETS_DIR || undefined,
      },
    ],
  };
}

/** The file under `root` for a URL path, or null if it escapes `root`. */
function resolveInside(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const file = path.resolve(root, `.${path.posix.normalize(decoded)}`);
  return file === root || file.startsWith(`${root}${path.sep}`) ? file : null;
}

async function readIfFile(file: string | null): Promise<Uint8Array | null> {
  if (!file) return null;
  try {
    const info = await stat(file);
    if (!info.isFile()) return null;
    return new Uint8Array(await readFile(file));
  } catch {
    return null;
  }
}

function send(
  c: Context,
  body: Uint8Array,
  rel: string,
  cacheControl: string,
  spa: SpaConfig,
): Response {
  const name = path.posix.basename(rel);
  const type =
    name === "manifest.webmanifest"
      ? "application/manifest+json"
      : (getMimeType(name) ?? "application/octet-stream");
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  };
  if (type.startsWith("text/html")) {
    headers["X-Frame-Options"] = spa.frameOptions;
    headers["Referrer-Policy"] = spa.referrerPolicy;
  }
  return c.body(body as Uint8Array<ArrayBuffer>, 200, headers);
}

function notFound(c: Context): Response {
  return c.body(null, 404, {
    // A chunk may only be missing mid-deploy: never let Cloudflare keep the 404.
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
}

const wantsHtml = (c: Context) => (c.req.header("accept") ?? "").includes("text/html");

export function staticHandler(config: StaticConfig): MiddlewareHandler {
  // Each SPA is skipped when its build is missing (dev runs Vite instead).
  const spas = config.spas
    .filter((spa) => existsSync(path.join(spa.root, "index.html")))
    .map((spa) => ({
      ...spa,
      root: path.resolve(spa.root),
      retainedDir: spa.retainedDir ? path.resolve(spa.retainedDir) : undefined,
    }));
  const legacyHosts = new Set(config.legacyHosts ?? []);
  const adminHosts = new Set(config.adminHosts ?? []);

  return async (c, next) => {
    // Hono runs GET routes for HEAD and drops the body, but the method stays HEAD.
    if (c.req.method !== "GET" && c.req.method !== "HEAD") return next();
    const urlPath = c.req.path;
    if (isApiPath(urlPath)) return next();

    const host = (c.req.header("host") ?? new URL(c.req.url).host).toLowerCase();
    if (legacyHosts.has(host) && config.appOrigin) {
      // Never a second copy of the app (its own service worker and install) on the old host.
      return c.redirect(`${config.appOrigin}${urlPath}${new URL(c.req.url).search}`, 302);
    }
    if (adminHosts.has(host) && urlPath !== "/admin" && !urlPath.startsWith("/admin/")) {
      return c.redirect("/admin/", 302);
    }

    const spa = spas.find(
      (s) => s.base === "" || urlPath === s.base || urlPath.startsWith(`${s.base}/`),
    );
    if (!spa) return next();

    const rel = urlPath.slice(spa.base.length) || "/";
    const isAsset = rel.startsWith("/assets/");

    if (rel !== "/") {
      const body = await readIfFile(resolveInside(spa.root, rel));
      if (body) {
        const cache = ALWAYS_FRESH.has(rel) ? NO_CACHE : isAsset ? IMMUTABLE : SHORT_CACHE;
        return send(c, body, rel, cache, spa);
      }
      if (isAsset && spa.retainedDir) {
        const old = await readIfFile(resolveInside(spa.retainedDir, rel));
        if (old) return send(c, old, rel, IMMUTABLE, spa);
      }
      // Never answer a missing script with HTML ("HTML as JS" MIME errors).
      if (isAsset || !wantsHtml(c)) return notFound(c);
    }

    const shell = await readIfFile(path.join(spa.root, "index.html"));
    if (!shell) return notFound(c);
    return send(c, shell, "/index.html", NO_CACHE, spa);
  };
}

export function mountStatic(app: Hono, config: StaticConfig = defaultStaticConfig()): void {
  for (const spa of config.spas) {
    if (!existsSync(path.join(spa.root, "index.html"))) {
      log("info", `No build at ${spa.root}, not serving ${spa.base || "/"}`);
    }
  }
  // Cloudflare compresses too; this covers direct and uncached requests. Only
  // requests that reach the frontends get here, never the SSE stream or exports.
  app.use("*", compress(), staticHandler(config));
  for (const spa of config.spas) {
    if (spa.retainedDir) void retainAssets(spa.root, spa.retainedDir);
  }
}

/**
 * Keeps hashed chunks from earlier deploys, so an installed PWA still on an
 * older build can finish loading it. `retainedDir` should be a persistent
 * volume. Never fails startup: a failure only costs the safety net.
 */
export async function retainAssets(
  root: string,
  retainedDir: string,
  days = Number(process.env.RETAIN_ASSETS_DAYS ?? 14),
): Promise<void> {
  const source = path.resolve(root, "assets");
  const archive = path.resolve(retainedDir, "assets");
  try {
    if (!existsSync(source)) return;
    await mkdir(archive, { recursive: true });
    // No preserveTimestamps: current files are stamped "now", so a file only
    // ages out `days` after the last deploy that still shipped it.
    await cp(source, archive, { recursive: true, force: true });
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    let pruned = 0;
    for (const entry of await readdir(archive, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const file = path.join(entry.parentPath, entry.name);
      if ((await stat(file)).mtimeMs < cutoff) {
        await rm(file, { force: true });
        pruned++;
      }
    }
    log("info", "Retained PWA assets", { archive, pruned });
  } catch (err) {
    log("warn", "Could not retain PWA assets", { archive, error: String(err) });
  }
}
