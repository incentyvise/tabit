/**
 * OAuth scopes of Tab's API. Kept here, free of server dependencies, so every
 * app and test can share one definition.
 */

export const MCP_READ_SCOPE = "tab:read";
export const MCP_WRITE_SCOPE = "tab:write";

/** Granular scopes for the REST API (`/api/v1`). */
export const API_TABS_READ_SCOPE = "tabs:read";
export const API_EXPENSES_READ_SCOPE = "expenses:read";
export const API_WEBHOOKS_SCOPE = "webhooks:manage";

/** Every scope a client may request. */
export const OAUTH_SCOPES: string[] = [
  "openid",
  "profile",
  "offline_access",
  MCP_READ_SCOPE,
  MCP_WRITE_SCOPE,
  API_TABS_READ_SCOPE,
  API_EXPENSES_READ_SCOPE,
  API_WEBHOOKS_SCOPE,
];

/**
 * `tab:read` predates the granular scopes, so it keeps implying the read
 * scopes. It does NOT imply `webhooks:manage`: that scope creates, replaces and
 * deletes a subscription, which a read-only grant must not do through the REST
 * API. (The legacy `/webhooks/*` endpoints still accept `tab:read` directly.)
 */
const SCOPE_IMPLIES: Readonly<Record<string, readonly string[]>> = {
  [MCP_READ_SCOPE]: [API_TABS_READ_SCOPE, API_EXPENSES_READ_SCOPE],
};

/** Whether a token's scopes satisfy `required`, directly or through a scope that implies it. */
export function hasScope(granted: readonly string[], required: string): boolean {
  if (granted.includes(required)) return true;
  return granted.some((g) => SCOPE_IMPLIES[g]?.includes(required));
}
