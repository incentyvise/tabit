import "./instrumentation.js";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { RPCHandler } from "@orpc/server/fetch";
import { CORSPlugin } from "@orpc/server/plugins";
import { auth } from "auth";
import { appRouter, startRealtime, type RpcContext } from "rpc";
import { resolveCorsOrigins } from "shared";
import { SLOW_RPC_MS } from "otel";
import { log } from "./lib/logger.js";
import { mountMcp } from "./mcp.js";
import { mountExport } from "./export.js";
import { API_V1_PREFIX, mountV1 } from "./v1/index.js";
import { registerWebhookFanoutListener } from "services";
import { startBackground } from "./background/index.js";
import { getBackgroundStatus } from "queue";

const app = new Hono();

const origins = resolveCorsOrigins();

/**
 * Endpoints MCP clients call directly (often from another origin, never with
 * cookies) get an open, credential-less CORS policy instead of the app's
 * allowlist: discovery, the MCP endpoint, and the OAuth token-side endpoints.
 * Consent/continue stay on the app policy because the PWA calls them with cookies.
 */
const OAUTH_PUBLIC_PATHS = new Set([
  "/api/auth/oauth2/token",
  "/api/auth/oauth2/register",
  "/api/auth/oauth2/revoke",
  "/api/auth/oauth2/introspect",
  "/api/auth/oauth2/userinfo",
  "/api/auth/jwks",
]);
const isMcpPublicPath = (path: string) =>
  path === "/mcp" ||
  path.startsWith(`${API_V1_PREFIX}/`) ||
  path.startsWith("/.well-known/") ||
  OAUTH_PUBLIC_PATHS.has(path);

const appCors = cors({
  origin: origins,
  credentials: true,
  allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowHeaders: [
    "Content-Type",
    "Authorization",
    "Cookie",
    "Accept",
    "Origin",
    "X-Requested-With",
  ],
  // Export downloads name their file here.
  exposeHeaders: ["Content-Disposition"],
});

app.use("*", (c, next) => (isMcpPublicPath(c.req.path) ? next() : appCors(c, next)));

// Nothing here belongs in search results.
app.use("*", async (c, next) => {
  await next();
  c.header("X-Robots-Tag", "noindex");
});

app.use("*", async (c, next) => {
  const start = Date.now();
  try {
    await next();
  } catch (err) {
    log("error", "Request threw", {
      method: c.req.method,
      path: c.req.path,
      error: String(err),
    });
    throw err;
  }
  const duration = Date.now() - start;
  const status = c.res.status;
  // The REST API logs its own requests, with request ids.
  const isRpc = c.req.path.startsWith("/rpc/") || c.req.path.startsWith(`${API_V1_PREFIX}/`);
  const isSlow = duration >= SLOW_RPC_MS;
  const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";

  // RPC middleware owns logging for /rpc/* (including slow + errors), the v1 app for /api/v1/*.
  if (isRpc) return;

  if (status >= 400 || isSlow) {
    const summary = `${c.req.method} ${c.req.path} ${status} ${duration}ms`;
    log(level, summary, {
      method: c.req.method,
      path: c.req.path,
      status,
      durationMs: duration,
    });
  }
});

// 503 only when a queue consumer has stopped: a restart fixes that. Failed
// cron runs show on the admin System page instead. This route is public, so
// it reports no error details.
app.get("/health", (c) => {
  const { mode, ok, workers } = getBackgroundStatus();
  const consumersDown = workers.some((w) => !w.running);
  return c.json(
    { status: consumersDown ? "degraded" : "ok", background: { mode, ok, workers } },
    consumersDown ? 503 : 200,
  );
});

mountMcp(app);
mountV1(app);
registerWebhookFanoutListener();
// Realtime events from background jobs arrive over Postgres LISTEN and stream out via `realtime.subscribe`.
const realtime = startRealtime();
mountExport(app);

app.on(["GET", "POST"], "/api/auth/*", async (c) => auth.handler(c.req.raw));

const rpcHandler = new RPCHandler(appRouter, {
  plugins: [new CORSPlugin()],
});

const BODY_PARSER_METHODS = new Set([
  "arrayBuffer",
  "blob",
  "formData",
  "json",
  "text",
] as const);

type BodyParserMethod = (typeof BODY_PARSER_METHODS extends Set<infer T>
  ? T
  : never) &
  string;

app.use("/rpc/*", async (c, next) => {
  const request = new Proxy(c.req.raw, {
    get(target, prop) {
      if (BODY_PARSER_METHODS.has(prop as BodyParserMethod)) {
        return () =>
          c.req[prop as "json" | "text" | "arrayBuffer" | "blob" | "formData"]();
      }
      return Reflect.get(target, prop, target);
    },
  });

  const context: RpcContext = { headers: c.req.raw.headers };

  const { matched, response } = await rpcHandler.handle(request, {
    prefix: "/rpc",
    context,
  });

  if (matched) {
    return c.newResponse(response.body, response);
  }

  await next();
});

app.onError((err, c) => {
  log("error", "Unhandled error", { error: String(err), path: c.req.path });
  return c.json({ error: "Internal server error" }, 500);
});

const port = Number(process.env.PORT ?? 3001);
const server = serve({ fetch: app.fetch, port }, () => {
  log("info", `API server listening on port ${port}`, { corsOrigins: origins });
});

// Queue consumers, webhook sweep and crons run in this process.
const stopBackground = startBackground();

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  log("info", `Received ${signal}, shutting down`);
  // Let in-flight jobs finish, but never hang a deploy.
  const timeout = setTimeout(() => process.exit(1), 15_000);
  timeout.unref();
  server.close();
  await stopBackground().catch((e) => log("error", "Background shutdown failed", { error: String(e) }));
  await realtime.close().catch(() => {});
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
