import type { Context } from "hono";
import type { z } from "zod";
import type { Principal, V1Env } from "./http.js";

export type HttpMethod = "get" | "post" | "put" | "delete";

export type ResponseDoc = {
  status: number;
  description: string;
  /** Body schema; omit for an empty body (204, 304). */
  schema?: z.ZodType;
};

export type HandlerArgs<P, Q, B> = {
  c: Context<V1Env>;
  principal: Principal;
  params: P;
  query: Q;
  body: B;
  /** The user's IANA timezone, which decides calendar dates. Loaded once per request. */
  timeZone: () => Promise<string | null>;
};

export type Reply = { status?: 200 | 201 | 204; body?: unknown };

export type RouteDef<P = unknown, Q = unknown, B = unknown> = {
  operationId: string;
  method: HttpMethod;
  /** OpenAPI-style path relative to `/api/v1`, e.g. `/tabs/{tabId}`. */
  path: string;
  summary: string;
  description?: string;
  tag: string;
  /** Scope the token needs, or null when any valid token will do. */
  scope: string | null;
  params?: z.ZodType<P>;
  query?: z.ZodType<Q>;
  body?: z.ZodType<B>;
  /** Documented responses. The first 2xx is the default success. */
  responses: ResponseDoc[];
  handle: (args: HandlerArgs<P, Q, B>) => Promise<Reply>;
};

/** Identity helper that infers the parsed types of params, query and body from their schemas. */
export function route<P = undefined, Q = undefined, B = undefined>(def: RouteDef<P, Q, B>): RouteDef<P, Q, B> {
  return def;
}
