import type { APIRoute } from "astro";
import { document } from "@/lib/openapi";

/** The same OpenAPI 3.1 document the API serves at /api/v1/openapi.json, for code generators and API clients. */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(document, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
  });
