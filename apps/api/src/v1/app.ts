import { type Context, Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { ZodError } from "zod";
import { getApiBaseUrl } from "auth";
import { user as userData } from "data";
import { log } from "../lib/logger.js";
import { metadataUrlForRequest } from "../lib/access-token.js";
import { createAuthMiddleware, requireScope } from "./auth.js";
import { ApiError, codeForStatus, errorBody } from "./errors.js";
import { resolveRequestId, sendJson, type V1Env } from "./http.js";
import { buildOpenApiDocument } from "./openapi.js";
import type { RouteDef } from "./registry.js";
import { routes as allRoutes } from "./routes.js";

/** Largest request body accepted. */
const MAX_BODY_BYTES = 64 * 1024;

export const API_V1_PREFIX = "/api/v1";

const tooLarge = () =>
  new ApiError("payload_too_large", `The request body must be at most ${MAX_BODY_BYTES / 1024} KB.`);
const SLOW_MS = 2000;

function issues(error: ZodError) {
  return error.issues.slice(0, 20).map((i) => ({ path: i.path.join("."), message: i.message }));
}

/** `/tabs/{tabId}` → `/tabs/:tabId`. A colon inside a segment (`/expenses:batchGet`) stays literal. */
function honoPath(path: string): string {
  return path.replace(/\{(\w+)\}/g, ":$1");
}

/**
 * The versioned public REST API, mounted at `/api/v1`. Routes come from one
 * registry (`routes.ts`) that also generates the OpenAPI document, so the
 * served spec always matches the behaviour.
 */
export function createV1App(routes: RouteDef<any, any, any>[] = allRoutes): Hono<V1Env> {
  const app = new Hono<V1Env>({ strict: false });

  // Request id first: every response, including 404s and auth failures, carries one.
  app.use("*", async (c, next) => {
    const requestId = resolveRequestId(c.req.header("x-request-id"));
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    c.header("X-Content-Type-Options", "nosniff");
    const start = Date.now();
    await next();
    const durationMs = Date.now() - start;
    const status = c.res.status;
    if (status >= 400 || durationMs >= SLOW_MS) {
      // Never log headers or bodies: they hold bearer tokens and webhook secrets.
      const principal = c.get("principal") as { clientId: string } | undefined;
      log(status >= 500 ? "error" : status >= 400 ? "warn" : "info", `${c.req.method} ${c.req.path} ${status} ${durationMs}ms`, {
        requestId,
        method: c.req.method,
        path: c.req.path,
        status,
        durationMs,
        clientId: principal?.clientId,
      });
    }
  });

  app.use(
    "*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "DPoP", "If-None-Match", "X-Request-Id"],
      exposeHeaders: ["WWW-Authenticate", "Retry-After", "ETag", "X-Request-Id", "RateLimit", "RateLimit-Policy"],
      maxAge: 86400,
    }),
  );

  // Bodies here are tiny (a URL, a list of ids). Refuse big ones before they are buffered.
  app.use(
    "*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () => {
        throw tooLarge();
      },
    }),
  );

  // The contract is public: no token needed to read it.
  const openapi = () => buildOpenApiDocument(routes, getApiBaseUrl());
  app.get("/openapi.json", (c) => sendJson(c, openapi(), 200, { shared: true }));

  app.use("*", createAuthMiddleware());

  for (const def of routes) {
    const middleware: MiddlewareHandler[] = def.scope ? [requireScope(def.scope)] : [];
    app.on(def.method.toUpperCase(), [honoPath(def.path)], ...middleware, async (c) => {
      const principal = c.get("principal");

      let params: unknown;
      let query: unknown;
      let body: unknown;
      if (def.params) {
        const r = def.params.safeParse(c.req.param());
        if (!r.success) throw new ApiError("invalid_request", "Invalid path parameter.", { details: { issues: issues(r.error) } });
        params = r.data;
      }
      if (def.query) {
        const r = def.query.safeParse(c.req.query());
        if (!r.success) throw new ApiError("invalid_request", "Invalid query parameter.", { details: { issues: issues(r.error) } });
        query = r.data;
      }
      if (def.body) {
        let text: string;
        try {
          text = await c.req.text();
        } catch {
          // The body limit aborts the stream once it is exceeded.
          throw tooLarge();
        }
        if (text.length > MAX_BODY_BYTES) throw tooLarge();
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          throw new ApiError("invalid_request", "The body must be valid JSON.");
        }
        const r = def.body.safeParse(raw);
        if (!r.success) throw new ApiError("invalid_request", "Invalid request body.", { details: { issues: issues(r.error) } });
        body = r.data;
      }

      let tz: Promise<string | null> | undefined;
      const timeZone = () =>
        (tz ??= userData.getById(principal.userId).then((u) => u?.timezone ?? null));

      const reply = await def.handle({ c, principal, params, query, body, timeZone });
      if (reply.status === 204) return c.body(null, 204);
      return sendJson(c, reply.body, reply.status === 201 ? 201 : 200);
    });
  }

  // Catch-all: a sub-app's `notFound` is ignored once it is mounted with
  // `app.route`, so unknown paths are answered here with the typed envelope.
  const notFound = (c: Context<V1Env>) =>
    c.json(errorBody("not_found", "No such endpoint.", c.get("requestId")), 404);
  app.all("*", notFound);
  app.notFound(notFound);

  app.onError((err, c) => {
    const requestId = c.get("requestId") ?? resolveRequestId(null);
    if (err instanceof ApiError) {
      for (const [k, v] of Object.entries(err.opts.headers ?? {})) c.header(k, v);
      if (err.status === 401 && !err.opts.headers?.["WWW-Authenticate"]) {
        c.header(
          "WWW-Authenticate",
          `Bearer resource_metadata="${metadataUrlForRequest(c.req.raw)}"`,
        );
      }
      return c.json(errorBody(err.code, err.message, requestId, err.opts.details), err.status as 400);
    }
    log("error", "v1 request failed", { requestId, path: c.req.path, error: err instanceof Error ? err.message : String(err) });
    return c.json(errorBody(codeForStatus(500), "Something went wrong. Quote the request id if you contact support.", requestId), 500);
  });

  return app;
}
