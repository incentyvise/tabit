import { z } from "zod";
import { MCP_SCOPE_DESCRIPTIONS } from "auth";
import { ERROR_EXAMPLES, REQUEST_EXAMPLES, RESPONSE_EXAMPLES, WEBHOOK_EVENT_EXAMPLE } from "./examples.js";
import type { RouteDef } from "./registry.js";
import { components, WebhookEvent } from "./schemas.js";

type Json = Record<string, unknown>;

const SCOPES = ["tabs:read", "expenses:read", "webhooks:manage", "tab:read"] as const;

const TAGS = [
  { name: "Identity", description: "Who the token acts for." },
  { name: "Tabs", description: "Group tabs and 1:1 tabs, with balances." },
  { name: "Ledger", description: "Expenses and settlements of one tab, as one ordered stream." },
  { name: "Expenses", description: "Expense detail: who owes and who paid how much." },
  { name: "Settlements", description: "Settlement detail." },
  { name: "Sync", description: "The change feed for incremental sync." },
  { name: "Webhooks", description: "A wake-up signal so clients do not have to poll." },
];

const DESCRIPTION = `Read access to a person's shared-expense ledger, for apps that mirror it (budgeting tools and the like).

**Conventions**

- **Money** is a decimal string in the tab's currency (\`"1210.00"\`), next to an ISO 4217 \`currency\`. Never a float. A balance is the caller's net: positive means they are owed.
- **Dates** are \`YYYY-MM-DD\` in the user's timezone (see \`GET /me\`); **timestamps** are RFC 3339 UTC.
- **Ids** are opaque and never reused. **Cursors** are opaque too: pass them back unchanged.
- **Pagination**: \`limit\` (default 50, max 200) and \`cursor\`; \`nextCursor\` is null on the last page.
- **Versions**: every expense, settlement and tab has a \`version\` that changes whenever the caller would see a difference.
- **Names** (tabs, people) are live display names. Look them up when you show them; do not store them.
- **Caching**: GET responses carry an \`ETag\`; send \`If-None-Match\` to get \`304\`.
- **Errors**: \`{ "error": { "code", "message", "requestId" } }\` with the matching HTTP status. Branch on \`code\`.
- **Rate limits**: per user and app, advertised in \`RateLimit-Policy\` and \`RateLimit\`. Over the limit: \`429\` with \`Retry-After\`.

**Staying in sync**: read each tab's ledger, keep \`changesCursor\` from the first page, then follow \`GET /changes\` from it. Use a webhook only as a wake-up signal. If the feed answers \`410 cursor_expired\`, read the ledgers again.

**Authentication** is OAuth 2.1: authorization code with PKCE, dynamic client registration, refresh tokens. Discovery: \`/.well-known/oauth-authorization-server/api/auth\`. A token only ever sees tabs its user belongs to; anything else is \`404\`.`;

const strip = (schema: Json): Json => {
  const { $schema: _s, $id: _i, ...rest } = schema;
  return rest;
};

function schemaRef(schema: z.ZodType): Json {
  const id = components.get(schema)?.id;
  if (id) return { $ref: `#/components/schemas/${id}` };
  return strip(z.toJSONSchema(schema, { target: "draft-2020-12", io: "output" }) as Json);
}

function inputSchema(schema: z.ZodType): Json {
  return strip(z.toJSONSchema(schema, { target: "draft-2020-12", io: "input", unrepresentable: "any" }) as Json);
}

function parametersOf(where: "path" | "query", schema: z.ZodType | undefined): Json[] {
  if (!schema) return [];
  const js = inputSchema(schema) as { properties?: Record<string, Json>; required?: string[] };
  return Object.entries(js.properties ?? {}).map(([name, prop]) => {
    const { description, ...rest } = prop as { description?: string } & Json;
    return {
      name,
      in: where,
      required: where === "path" || (js.required ?? []).includes(name),
      ...(description ? { description } : {}),
      schema: rest,
    };
  });
}

const HEADERS = {
  ETag: { description: "Validator for `If-None-Match`.", schema: { type: "string" } },
  RetryAfter: { description: "Seconds to wait before retrying.", schema: { type: "integer", minimum: 0 } },
  WwwAuthenticate: {
    description: "RFC 6750 challenge; includes `resource_metadata` for discovery and, for scope errors, the missing `scope`.",
    schema: { type: "string" },
  },
};

function exampleOf(def: RouteDef<any, any, any>, status: number): { example?: unknown } {
  const example = RESPONSE_EXAMPLES[def.operationId]?.[status] ?? ERROR_EXAMPLES[status];
  return example === undefined ? {} : { example };
}

function responseOf(def: RouteDef<any, any, any>, r: RouteDef["responses"][number]): Json {
  const headers: Record<string, Json> = {};
  if (r.status === 200 && def.method === "get") headers.ETag = { $ref: "#/components/headers/ETag" };
  if (r.status === 429) headers["Retry-After"] = { $ref: "#/components/headers/RetryAfter" };
  if (r.status === 401 || r.status === 403) headers["WWW-Authenticate"] = { $ref: "#/components/headers/WwwAuthenticate" };
  return {
    description: r.description,
    ...(Object.keys(headers).length ? { headers } : {}),
    ...(r.schema ? { content: { "application/json": { schema: schemaRef(r.schema), ...exampleOf(def, r.status) } } } : {}),
  };
}

/** Builds the OpenAPI 3.1 document for the registered routes. */
export function buildOpenApiDocument(routes: RouteDef<any, any, any>[], apiBaseUrl: string): Json {
  const { schemas } = z.toJSONSchema(components, {
    target: "draft-2020-12",
    io: "output",
    uri: (id) => `#/components/schemas/${id}`,
  }) as { schemas: Record<string, Json> };

  const paths: Record<string, Record<string, Json>> = {
    "/openapi.json": {
      get: {
        operationId: "getOpenApiDocument",
        summary: "This document",
        tags: ["Identity"],
        security: [],
        responses: { "200": { description: "The OpenAPI 3.1 document.", content: { "application/json": { schema: { type: "object" } } } } },
      },
    },
  };

  for (const def of routes) {
    const hasConditional = def.responses.some((r) => r.status === 304);
    const operation: Json = {
      operationId: def.operationId,
      summary: def.summary,
      ...(def.description ? { description: def.description } : {}),
      tags: [def.tag],
      security: def.scope ? [{ oauth2: [def.scope] }] : [],
      parameters: [
        ...parametersOf("path", def.params),
        ...parametersOf("query", def.query),
        ...(hasConditional
          ? [{ name: "If-None-Match", in: "header", required: false, description: "An `ETag` from an earlier response.", schema: { type: "string" } }]
          : []),
      ],
      ...(def.body
        ? { requestBody: { required: true, content: { "application/json": { schema: inputSchema(def.body), ...(REQUEST_EXAMPLES[def.operationId] ? { example: REQUEST_EXAMPLES[def.operationId] } : {}) } } } }
        : {}),
      responses: Object.fromEntries(def.responses.map((r) => [String(r.status), responseOf(def, r)])),
    };
    if ((operation.parameters as Json[]).length === 0) delete operation.parameters;
    (paths[def.path] ??= {})[def.method] = operation;
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Tab API",
      version: "1.0.0",
      summary: "Read-only API for a person's shared expenses, with a change feed and webhooks.",
      description: DESCRIPTION,
      license: { name: "AGPL-3.0-only", identifier: "AGPL-3.0-only" },
    },
    servers: [{ url: `${apiBaseUrl}/api/v1` }],
    tags: TAGS,
    security: [{ oauth2: [] }],
    paths,
    webhooks: {
      event: {
        post: {
          operationId: "receiveWebhookEvent",
          summary: "An event Tab sends to your webhook URL",
          description:
            "Signed with `Tab-Signature: t=<unix>,v1=<hex HMAC-SHA256 of \"<t>.<raw body>\">`. Answer `2xx` quickly and do the work afterwards. Any other status is retried with exponential backoff for about 24 hours; `410` deletes the subscription. Events carry ids and versions only, never names or amounts: fetch details with the API. De-duplicate on `id` (also the `Tab-Event-Id` header).",
          requestBody: { required: true, content: { "application/json": { schema: schemaRef(WebhookEvent), example: WEBHOOK_EVENT_EXAMPLE } } },
          responses: { "2XX": { description: "Received." } },
        },
      },
    },
    components: {
      schemas,
      headers: {
        ETag: HEADERS.ETag,
        RetryAfter: HEADERS.RetryAfter,
        WwwAuthenticate: HEADERS.WwwAuthenticate,
      },
      securitySchemes: {
        oauth2: {
          type: "oauth2",
          description:
            "OAuth 2.1 authorization code with PKCE. Register a client with dynamic client registration (`/api/auth/oauth2/register`). Request `offline_access` for a refresh token. `tab:read` is the older read scope and implies `tabs:read` and `expenses:read`, but not `webhooks:manage`.",
          flows: {
            authorizationCode: {
              authorizationUrl: `${apiBaseUrl}/api/auth/oauth2/authorize`,
              tokenUrl: `${apiBaseUrl}/api/auth/oauth2/token`,
              refreshUrl: `${apiBaseUrl}/api/auth/oauth2/token`,
              scopes: Object.fromEntries(SCOPES.map((s) => [s, MCP_SCOPE_DESCRIPTIONS[s] ?? s])),
            },
          },
        },
      },
    },
  };
}
