import { createHash, randomBytes } from "node:crypto";
import type { Context } from "hono";

export type Principal = {
  userId: string;
  clientId: string;
  /** Scopes on the access token, as granted. Use `hasScope` to test them. */
  scopes: readonly string[];
};

export type V1Env = {
  Variables: {
    requestId: string;
    principal: Principal;
  };
};

const REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;

/** Accepts a caller's `X-Request-Id` when it looks sane, so one id can follow a request across systems. */
export function resolveRequestId(incoming: string | undefined | null): string {
  if (incoming && REQUEST_ID.test(incoming)) return incoming;
  return `req_${randomBytes(12).toString("base64url")}`;
}

/** Weak ETag over the serialized body: the same JSON gives the same tag. */
export function etagFor(body: string): string {
  return `W/"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"`;
}

/** Whether an `If-None-Match` header (a list, or `*`) matches `etag`, using weak comparison. */
export function matchesIfNoneMatch(header: string | undefined | null, etag: string): boolean {
  if (!header) return false;
  if (header.trim() === "*") return true;
  const strip = (t: string) => t.trim().replace(/^W\//, "");
  const want = strip(etag);
  return header.split(",").some((t) => strip(t) === want);
}

/**
 * Sends JSON. GET 200s carry an ETag and answer `If-None-Match` with 304, so
 * clients revalidate cheaply. Responses are per user, so shared caches must
 * not keep them (`shared` is for public documents like the OpenAPI spec).
 */
export function sendJson(
  c: Context<V1Env>,
  data: unknown,
  status: 200 | 201 = 200,
  opts: { shared?: boolean } = {},
): Response {
  const body = JSON.stringify(data);
  if (opts.shared) {
    c.header("Cache-Control", "public, max-age=300");
  } else {
    c.header("Cache-Control", "private, no-cache");
    c.header("Vary", "Authorization");
  }
  if (c.req.method === "GET" && status === 200) {
    const etag = etagFor(body);
    c.header("ETag", etag);
    if (matchesIfNoneMatch(c.req.header("if-none-match"), etag)) return c.body(null, 304);
  }
  c.header("Content-Type", "application/json; charset=utf-8");
  return c.body(body, status);
}
