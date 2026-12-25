import { requireMcpAuth } from "@better-auth/mcp";
import {
  auth,
  getApiBaseUrl,
  getLegacyApiUrl,
  getLegacyMcpResource,
  getMcpResource,
  issuerFor,
  resourceMetadataUrl,
} from "auth";

/**
 * OAuth access-token checks for /api/mcp, the legacy /mcp and /api/v1.
 *
 * Tokens are JWTs that name their issuer (`iss`) and resource (`aud`).
 * `requireMcpAuth` checks one issuer and one resource. During the move from
 * api.tabit.in to app.tabit.in an endpoint may accept more than one of each:
 * tokens minted before the move have the old issuer, and tokens refreshed
 * after it keep the old resource (the refresh grant copies it) but get the new
 * issuer. So one handler is built per (issuer, resource) pair and the token's
 * unverified claims only pick which one runs; that handler then verifies the
 * signature, issuer, resource and expiry as usual.
 */

type Claims = Record<string, unknown>;
type Handler = (request: Request, claims: Claims) => Promise<Response>;

export type TokenVerifierOptions = {
  /** Resources (`aud`) this endpoint accepts. */
  resources: string[];
  /** Issuers (`iss`) this endpoint accepts. */
  issuers: string[];
  /** The resource named in challenges when a request has no usable token. */
  challengeResource: (request: Request) => string;
  requiredScopes?: string[];
  challengeScopes?: string[];
};

/** The JWT payload of the request's bearer or DPoP token, without verifying it. Empty if there is none. */
export function peekTokenClaims(request: Request): Claims {
  const header = request.headers.get("authorization") ?? "";
  const match = /^(?:Bearer|DPoP)\s+([^\s]+)$/i.exec(header.trim());
  const payload = match?.[1]?.split(".")[1];
  if (!payload) return {};
  try {
    const json = Buffer.from(payload, "base64url").toString("utf8");
    const claims = JSON.parse(json) as unknown;
    return claims && typeof claims === "object" ? (claims as Claims) : {};
  } catch {
    return {};
  }
}

/** Which configured (issuer, resource) pair should verify this token. Exported for tests. */
export function pickVerification(
  claims: Claims,
  opts: Pick<TokenVerifierOptions, "resources" | "issuers">,
  challengeResource: string,
): { issuer: string; resource: string } {
  const iss = typeof claims.iss === "string" ? claims.iss : undefined;
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const issuer = iss && opts.issuers.includes(iss) ? iss : opts.issuers[0]!;
  const resource =
    auds.find((a): a is string => typeof a === "string" && opts.resources.includes(a)) ??
    (opts.resources.includes(challengeResource) ? challengeResource : opts.resources[0]!);
  return { issuer, resource };
}

export function createTokenVerifier(handler: Handler, opts: TokenVerifierOptions) {
  const handlers = new Map<string, (request: Request) => Promise<Response>>();
  for (const issuer of opts.issuers) {
    for (const resource of opts.resources) {
      handlers.set(
        `${issuer} ${resource}`,
        requireMcpAuth(auth, handler, {
          resource,
          issuer,
          requiredScopes: opts.requiredScopes,
          challengeScopes: opts.challengeScopes,
        }),
      );
    }
  }
  return (request: Request): Promise<Response> => {
    const { issuer, resource } = pickVerification(
      peekTokenClaims(request),
      opts,
      opts.challengeResource(request),
    );
    return handlers.get(`${issuer} ${resource}`)!(request);
  };
}

/** Hostname of the legacy API origin, or null when there is none. */
export function legacyHost(): string | null {
  const legacy = getLegacyApiUrl();
  return legacy ? new URL(legacy).host : null;
}

/** True when the request arrived on the legacy API hostname (api.tabit.in). */
export function isLegacyHost(request: Request): boolean {
  const host = legacyHost();
  if (!host) return false;
  const requestHost = request.headers.get("host") ?? new URL(request.url).host;
  return requestHost.toLowerCase() === host.toLowerCase();
}

/** Issuers to accept: the current one, plus the legacy one during the transition. */
export function acceptedIssuers(): string[] {
  const legacy = getLegacyApiUrl();
  return legacy ? [issuerFor(getApiBaseUrl()), issuerFor(legacy)] : [issuerFor(getApiBaseUrl())];
}

/** The resource a request's challenge should point at: the legacy one on the legacy host. */
export function resourceForRequest(request: Request): string {
  const legacy = getLegacyMcpResource();
  return legacy && isLegacyHost(request) ? legacy : getMcpResource();
}

/** `resource_metadata` URL for the resource this request belongs to. */
export function metadataUrlForRequest(request: Request): string {
  return resourceMetadataUrl(resourceForRequest(request));
}
