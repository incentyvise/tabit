import type { Context, Hono } from "hono";
import { auth } from "auth";
import { consumeRateLimit } from "queue";
import { exportService } from "services";
import { log } from "./lib/logger.js";

/** Full exports per user per hour. Each one reads every tab the user is in. */
const FULL_EXPORTS_PER_HOUR = 5;
/** Single-tab CSV downloads per user per hour. */
const TAB_EXPORTS_PER_HOUR = 60;

function attachment(fileName: string): string {
  return `attachment; filename="${fileName.replace(/[^\w.-]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

async function sessionUserId(c: Context): Promise<string | null> {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  return session?.user?.id ?? null;
}

async function limited(c: Context, key: string, limit: number): Promise<Response | null> {
  const result = await consumeRateLimit(key, limit, 3600);
  if (result.allowed) return null;
  const minutes = Math.max(1, Math.ceil(result.retryAfterSec / 60));
  c.header("Retry-After", String(result.retryAfterSec));
  return c.json({ error: `Too many exports. Try again in ${minutes} min.` }, 429);
}

/**
 * Data export downloads at /api/export. Plain GET routes rather than RPC so
 * the browser gets a file (ZIP or CSV) with a proper name. Cookie-authenticated
 * like /api/rpc. `/export` stays as an alias for PWAs on an older build until
 * the api.tabit.in cutoff (docs/single-origin-plan.md).
 */
export function mountExport(app: Hono) {
  for (const prefix of ["/api/export", "/export"]) mountExportAt(app, prefix);
}

function mountExportAt(app: Hono, prefix: string) {
  app.get(prefix, async (c) => {
    const userId = await sessionUserId(c);
    if (!userId) return c.json({ error: "Unauthorized" }, 401);
    const blocked = await limited(c, `export:${userId}`, FULL_EXPORTS_PER_HOUR);
    if (blocked) return blocked;

    const start = Date.now();
    const archive = await exportService.buildUserArchive(userId);
    if (!archive) return c.json({ error: "Account not found" }, 404);
    log("info", "Data export downloaded", {
      userId,
      bytes: archive.body.byteLength,
      durationMs: Date.now() - start,
    });
    return c.body(archive.body as Uint8Array<ArrayBuffer>, 200, {
      "Content-Type": "application/zip",
      "Content-Disposition": attachment(archive.fileName),
      "Cache-Control": "no-store",
    });
  });

  app.get(`${prefix}/tabs/:tabId`, async (c) => {
    const userId = await sessionUserId(c);
    if (!userId) return c.json({ error: "Unauthorized" }, 401);
    const blocked = await limited(c, `export-tab:${userId}`, TAB_EXPORTS_PER_HOUR);
    if (blocked) return blocked;

    const csv = await exportService.buildTabCsv(userId, c.req.param("tabId"));
    if (!csv) return c.json({ error: "Tab not found" }, 404);
    // BOM so Excel reads names and currency symbols as UTF-8.
    return c.body(`\uFEFF${csv.body}`, 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": attachment(csv.fileName),
      "Cache-Control": "no-store",
    });
  });
}
