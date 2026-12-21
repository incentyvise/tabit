import type { Hono } from "hono";
import { cors } from "hono/cors";
import { requireMcpAuth } from "@better-auth/mcp";
import { auth, getApiBaseUrl, getMcpResource, isMcpEnabled, MCP_READ_SCOPE } from "auth";
import { oauthApp, user as userData } from "data";
import { consumeRateLimit } from "queue";
import { webhookService } from "services";
import { log } from "./lib/logger.js";

/** Requests per user per minute on /webhooks/*. */
const WEBHOOK_API_RATE_LIMIT_PER_MIN = (() => {
  const n = Number(process.env.WEBHOOK_API_RATE_LIMIT_PER_MIN);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 30;
})();

function json(status: number, body: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function view(s: {
  id: string;
  url: string;
  status: string;
  lastSuccessAt: Date | null;
  failureCount: number;
}) {
  return {
    id: s.id,
    url: s.url,
    status: s.status,
    lastSuccessAt: s.lastSuccessAt ? s.lastSuccessAt.toISOString() : null,
    failureCount: s.failureCount,
  };
}

/**
 * Webhook subscription endpoints. Authenticated like /mcp: an OAuth bearer
 * token with `tab:read`, whose consent is re-checked on every request.
 *
 *   PUT    /webhooks/subscription            { "url": "https://…" }
 *   GET    /webhooks/subscription
 *   DELETE /webhooks/subscription
 *   POST   /webhooks/subscription/rotate-secret
 *   POST   /webhooks/subscription/test
 */
export function mountWebhooks(app: Hono): void {
  if (!isMcpEnabled()) return;

  const resource = getMcpResource();
  const resourceMetadataUrl = `${getApiBaseUrl()}/.well-known/oauth-protected-resource/mcp`;

  app.use(
    "/webhooks/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "PUT", "POST", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "DPoP"],
      exposeHeaders: ["WWW-Authenticate", "Retry-After"],
      maxAge: 86400,
    }),
  );

  const protectedRoute = requireMcpAuth(
    auth,
    async (request, claims) => {
      const userId = typeof claims.sub === "string" ? claims.sub : null;
      const clientId = typeof claims.azp === "string" ? claims.azp : null;
      if (!userId || !clientId) return json(401, { error: "invalid_token" });

      const [hasConsent, account] = await Promise.all([
        oauthApp.hasConsent(userId, clientId),
        userData.getAccessStatus(userId),
      ]);
      if (!hasConsent || account === "missing") {
        return json(
          401,
          { error: "invalid_token", message: "This app was disconnected from Tab. Reconnect to continue." },
          {
            "WWW-Authenticate": `Bearer error="invalid_token", error_description="access revoked", resource_metadata="${resourceMetadataUrl}"`,
          },
        );
      }
      if (account === "banned") return json(403, { error: "forbidden", message: "This Tab account is suspended." });

      const limit = await consumeRateLimit(`webhooks:${userId}`, WEBHOOK_API_RATE_LIMIT_PER_MIN, 60);
      if (!limit.allowed) {
        return json(
          429,
          { error: "rate_limited", message: `Too many requests. Try again in ${limit.retryAfterSec}s.` },
          { "Retry-After": String(limit.retryAfterSec) },
        );
      }

      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, "");
      const method = request.method;

      const fail = (r: { error: string; status: number }) =>
        json(r.status, { error: r.status === 404 ? "not_found" : r.status === 403 ? "forbidden" : "invalid_request", message: r.error });

      if (path === "/webhooks/subscription") {
        if (method === "PUT") {
          let body: unknown;
          try {
            body = await request.json();
          } catch {
            return json(400, { error: "invalid_request", message: "Body must be JSON" });
          }
          const rawUrl = (body as { url?: unknown } | null)?.url;
          if (typeof rawUrl !== "string") {
            return json(400, { error: "invalid_request", message: "url is required" });
          }
          const r = await webhookService.put(userId, clientId, rawUrl);
          if (!r.success) return fail(r);
          const d = r.data;
          return json(d.created ? 201 : 200, {
            id: d.id,
            url: d.url,
            ...(d.secret ? { secret: d.secret } : {}),
            createdAt: d.createdAt.toISOString(),
          });
        }
        if (method === "GET") {
          const r = await webhookService.get(userId, clientId);
          if (!r.success) return fail(r);
          return json(200, view(r.data));
        }
        if (method === "DELETE") {
          const r = await webhookService.remove(userId, clientId);
          if (!r.success) return fail(r);
          return new Response(null, { status: 204 });
        }
      }
      if (path === "/webhooks/subscription/rotate-secret" && method === "POST") {
        const r = await webhookService.rotateSecret(userId, clientId);
        if (!r.success) return fail(r);
        return json(200, { id: r.data.id, secret: r.data.secret });
      }
      if (path === "/webhooks/subscription/test" && method === "POST") {
        const r = await webhookService.test(userId, clientId);
        if (!r.success) return fail(r);
        return json(200, r.data);
      }
      return json(404, { error: "not_found" });
    },
    { resource, requiredScopes: [MCP_READ_SCOPE], challengeScopes: [MCP_READ_SCOPE] },
  );

  app.all("/webhooks/*", (c) => protectedRoute(c.req.raw));
  log("info", "Webhook endpoints mounted", { path: "/webhooks/subscription" });
}
