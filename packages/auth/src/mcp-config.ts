/**
 * Shared configuration for Tab's MCP server and the OAuth authorization server
 * that protects it. The API mounts the MCP endpoint at `${apiBaseUrl}/api/mcp`.
 *
 * During the move from api.tabit.in to app.tabit.in, `LEGACY_API_URL` keeps
 * the old MCP endpoint (`${legacyApiUrl}/mcp`) and its tokens working. See
 * docs/single-origin-plan.md.
 */

import {
  API_EXPENSES_READ_SCOPE,
  API_TABS_READ_SCOPE,
  API_WEBHOOKS_SCOPE,
  MCP_READ_SCOPE,
  MCP_WRITE_SCOPE,
  getAppUrl,
  getPublicUrl,
  stripTrailingSlash,
} from "shared";

/** Public origin of the app and API: Better Auth's `baseURL`. */
export const getApiBaseUrl = getPublicUrl;

/**
 * The old API origin (https://api.tabit.in), still served for a transition
 * period so MCP and REST clients connected to it keep working. Null when
 * unset or the same as the public origin.
 */
export function getLegacyApiUrl(): string | null {
  const raw = process.env.LEGACY_API_URL?.trim();
  if (!raw) return null;
  const url = stripTrailingSlash(raw);
  return url === getApiBaseUrl() ? null : url;
}

/** Better Auth's issuer for an origin: `${origin}/api/auth`. */
export function issuerFor(origin: string): string {
  return `${stripTrailingSlash(origin)}/api/auth`;
}

/** Public URL of the PWA, which hosts the login and consent screens. */
export const getPwaUrl = getAppUrl;

/** MCP is on by default; set `MCP_ENABLED=false` (or `0`) to turn it off. */
export function isMcpEnabled(): boolean {
  const raw = (process.env.MCP_ENABLED ?? "").trim().toLowerCase();
  return !(raw === "false" || raw === "0" || raw === "off" || raw === "no");
}

/** Canonical protected-resource identifier; access tokens carry it as `aud`. */
export function getMcpResource(): string {
  return `${getApiBaseUrl()}/api/mcp`;
}

/** The old MCP resource (`${LEGACY_API_URL}/mcp`), still accepted during the transition. */
export function getLegacyMcpResource(): string | null {
  const legacy = getLegacyApiUrl();
  return legacy ? `${legacy}/mcp` : null;
}

/** RFC 9728 metadata URL for a resource: the well-known path is inserted before the resource's path. */
export function resourceMetadataUrl(resource: string): string {
  const url = new URL(resource);
  const path = url.pathname.replace(/\/$/, "");
  return `${url.origin}/.well-known/oauth-protected-resource${path}`;
}

export {
  API_EXPENSES_READ_SCOPE,
  API_TABS_READ_SCOPE,
  API_WEBHOOKS_SCOPE,
  MCP_READ_SCOPE,
  MCP_WRITE_SCOPE,
  OAUTH_SCOPES,
  hasScope,
} from "shared";

/** Human-readable descriptions shown on the consent screen. */
export const MCP_SCOPE_DESCRIPTIONS: Record<string, string> = {
  [MCP_READ_SCOPE]: "See your tabs, friends, balances, expenses and settlements, and be notified when they change",
  [MCP_WRITE_SCOPE]:
    "Add, edit and delete expenses and settlements, manage tabs, and send friend requests, pokes and payment reminders",
  [API_TABS_READ_SCOPE]: "See your tabs, their members and your balances, and the change feed that tells an app what changed",
  [API_EXPENSES_READ_SCOPE]: "See the expenses and settlements you are involved in, and who owes what on each",
  [API_WEBHOOKS_SCOPE]: "Register a URL that is notified when your tabs change",
  offline_access: "Stay connected without asking you to sign in again",
  openid: "Confirm your identity",
  profile: "See your name and username",
};

export { KNOWN_MCP_CLIENT_HOSTS, knownClientForHost, hostOf, describeOAuthClient } from "shared";
