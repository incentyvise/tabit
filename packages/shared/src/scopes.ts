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

/** Whether a token's scopes include `required`. */
export function hasScope(granted: readonly string[], required: string): boolean {
  return granted.includes(required);
}
