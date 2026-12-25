import { createMiddleware } from "hono/factory";
import { getLegacyMcpResource, getMcpResource, hasScope } from "auth";
import {
  acceptedIssuers,
  createTokenVerifier,
  metadataUrlForRequest,
  resourceForRequest,
} from "../lib/access-token.js";
import { oauthApp, user as userData } from "data";
import { consumeRateLimit } from "queue";
import { ApiError, codeForStatus, errorBody } from "./errors.js";
import type { Principal, V1Env } from "./http.js";

/** Requests per minute per (user, app). Detail reads come in bursts of ~30, so this is generous. */
export const API_RATE_LIMIT_PER_MIN = (() => {
  const n = Number(process.env.API_RATE_LIMIT_PER_MIN);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 600;
})();
const WINDOW_SEC = 60;

type Outcome = { principal: Principal; rate?: { remaining?: number; resetSec?: number } } | { error: ApiError };

/**
 * Authenticates a request with an OAuth 2.1 bearer access token (the same
 * tokens `/mcp` accepts), then enforces what a bearer token alone does not:
 * consent is re-checked on every request (revoking an app takes effect at
 * once), banned users are refused, and each (user, app) pair is rate limited.
 *
 * Failures come back in the API's own error envelope. Scopes are checked per
 * route by `requireScope`, because they differ between endpoints.
 */
export function createAuthMiddleware() {
  // Tokens for the old resource (https://api.tabit.in/mcp) keep working during
  // the move to app.tabit.in, on either host.
  const legacyResource = getLegacyMcpResource();
  const resources = legacyResource ? [getMcpResource(), legacyResource] : [getMcpResource()];
  const outcomes = new WeakMap<Request, Outcome>();

  const verify = createTokenVerifier(
    async (request, claims) => {
      const resourceMetadata = metadataUrlForRequest(request);
      const userId = typeof claims.sub === "string" ? claims.sub : null;
      const clientId = typeof claims.azp === "string" ? claims.azp : null;
      if (!userId || !clientId) {
        outcomes.set(request, { error: new ApiError("unauthorized", "The access token is not valid.") });
        return new Response(null, { status: 204 });
      }

      const [hasConsent, account, client] = await Promise.all([
        oauthApp.hasConsent(userId, clientId),
        userData.getAccessStatus(userId),
        oauthApp.getClient(clientId),
      ]);
      // A client an admin disabled is cut off at once, like a revoked consent.
      if (!hasConsent || account === "missing" || !client || client.disabled) {
        outcomes.set(request, {
          error: new ApiError("unauthorized", "This app was disconnected from Tab. Ask the user to connect it again.", {
            headers: {
              "WWW-Authenticate": `Bearer error="invalid_token", error_description="access revoked", resource_metadata="${resourceMetadata}"`,
            },
          }),
        });
        return new Response(null, { status: 204 });
      }
      if (account === "banned") {
        outcomes.set(request, { error: new ApiError("forbidden", "This Tab account is suspended.") });
        return new Response(null, { status: 204 });
      }

      const limit = await consumeRateLimit(`api:${userId}:${clientId}`, API_RATE_LIMIT_PER_MIN, WINDOW_SEC);
      if (!limit.allowed) {
        outcomes.set(request, {
          error: new ApiError("rate_limited", `Too many requests. Retry in ${limit.retryAfterSec}s.`, {
            headers: { "Retry-After": String(limit.retryAfterSec) },
          }),
        });
        return new Response(null, { status: 204 });
      }

      const scopes = typeof claims.scope === "string" ? claims.scope.split(" ").filter(Boolean) : [];
      outcomes.set(request, {
        principal: { userId, clientId, scopes },
        rate: { remaining: limit.remaining, resetSec: limit.resetSec },
      });
      return new Response(null, { status: 204 });
    },
    // No `requiredScopes` here: they differ per route and are checked by `requireScope`.
    {
      resources,
      issuers: acceptedIssuers(),
      challengeResource: resourceForRequest,
      challengeScopes: ["tabs:read", "expenses:read", "webhooks:manage"],
    },
  );

  return createMiddleware<V1Env>(async (c, next) => {
    const request = c.req.raw;
    const res = await verify(request);
    const outcome = outcomes.get(request);
    outcomes.delete(request);

    if (outcome && "principal" in outcome) {
      c.set("principal", outcome.principal);
      c.header("RateLimit-Policy", `"default";q=${API_RATE_LIMIT_PER_MIN};w=${WINDOW_SEC}`);
      if (outcome.rate?.remaining !== undefined && outcome.rate.resetSec !== undefined) {
        c.header("RateLimit", `"default";r=${outcome.rate.remaining};t=${outcome.rate.resetSec}`);
      }
      return next();
    }
    if (outcome) throw outcome.error;

    // The OAuth layer refused the token itself (missing, malformed, expired, wrong audience).
    const www = res.headers.get("www-authenticate");
    throw new ApiError(
      res.status === 403 ? "forbidden" : codeForStatus(res.status === 200 ? 401 : res.status),
      res.status === 401 || res.status === 200
        ? "Missing, invalid or expired access token. Refresh it with your refresh token, or send the user through authorization again."
        : "The access token does not allow this request.",
      { status: res.status === 200 ? 401 : res.status, headers: www ? { "WWW-Authenticate": www } : undefined },
    );
  });
}

/** Rejects the request unless the token carries `scope`, directly or through a scope that implies it. */
export function requireScope(scope: string) {
  return createMiddleware<V1Env>(async (c, next) => {
    const { scopes } = c.get("principal");
    if (!hasScope(scopes, scope)) {
      throw new ApiError("insufficient_scope", `This endpoint needs the \`${scope}\` scope.`, {
        details: { requiredScopes: [scope] },
        headers: {
          "WWW-Authenticate": `Bearer error="insufficient_scope", scope="${scope}", resource_metadata="${metadataUrlForRequest(c.req.raw)}"`,
        },
      });
    }
    return next();
  });
}

export { errorBody };
