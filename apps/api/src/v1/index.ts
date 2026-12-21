import type { Hono } from "hono";
import { isMcpEnabled } from "auth";
import { log } from "../lib/logger.js";
import { API_V1_PREFIX, createV1App } from "./app.js";

/**
 * Mounts the public REST API. It relies on the OAuth provider that also
 * protects `/mcp`, so it is switched off together with it (`MCP_ENABLED=false`).
 */
export function mountV1(app: Hono): void {
  if (!isMcpEnabled()) return;
  app.route(API_V1_PREFIX, createV1App());
  log("info", "REST API mounted", { path: API_V1_PREFIX });
}

export { API_V1_PREFIX };
