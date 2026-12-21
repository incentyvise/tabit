import spec from "../data/openapi.json";

/**
 * The API reference is built from the OpenAPI document the API itself
 * generates (apps/api, `pnpm openapi:generate`). Nothing here is written by hand
 * per endpoint, so the reference cannot disagree with the API.
 */

// JSON Schema is open-ended; this reads only the keywords the document uses.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

export const document = spec as Json;
export const apiBase: string = document.servers[0].url;

export const METHODS = ["get", "post", "put", "delete"] as const;
export type Method = (typeof METHODS)[number];

const resolveRef = (ref: string): Json => {
  const [, , , name] = ref.split("/");
  const schema: Json = { ...document.components.schemas[name!] };
  delete schema.$schema;
  delete schema.$id;
  return schema;
};

/** Follows `$ref`s, keeping the referring site's own description. */
export function deref(schema: Json): Json {
  if (!schema.$ref) return schema;
  const { $ref, ...local } = schema;
  return { ...resolveRef($ref), ...local };
}

export interface Row {
  /** Dotted path from the root, e.g. `items[].paidBy.name`. */
  path: string;
  depth: number;
  /** `string`, `integer`, `object`, `array<object>`, … */
  type: string;
  required: boolean;
  nullable: boolean;
  description?: string;
  /** Allowed values, for enums. */
  values?: string[];
  /** Facts a reader needs that the type does not say: format, bounds, default. */
  notes: string[];
  /** For members of a `oneOf`: which variant this row belongs to, e.g. `type = "expense"`. */
  variant?: string;
}

const PATTERNS: Record<string, string> = {
  "^-?\\d+(\\.\\d+)?$": "decimal string",
  "^\\d{4}-\\d{2}-\\d{2}$": "YYYY-MM-DD",
  "^[A-Z]{3}$": "ISO 4217",
};

/** Splits `null` out of `anyOf: [X, { type: "null" }]` (how nullable fields are written). */
function splitNullable(schema: Json): { schema: Json; nullable: boolean } {
  const options: Json[] | undefined = schema.anyOf;
  if (!options?.some((o) => o.type === "null")) {
    const types: unknown = schema.type;
    if (Array.isArray(types) && types.includes("null")) {
      return { schema: { ...schema, type: types.find((t) => t !== "null") }, nullable: true };
    }
    return { schema, nullable: false };
  }
  const rest = options.filter((o) => o.type !== "null");
  const outer: Json = { ...schema };
  delete outer.anyOf;
  if (rest.length === 1) return { schema: { ...outer, ...rest[0] }, nullable: true };
  return { schema: { ...outer, anyOf: rest }, nullable: true };
}

function notesOf(schema: Json): string[] {
  const notes: string[] = [];
  if (schema.pattern) notes.push(PATTERNS[schema.pattern] ?? `pattern ${schema.pattern}`);
  if (schema.format) notes.push(schema.format);
  if (schema.const !== undefined) notes.push(`always ${JSON.stringify(schema.const)}`);
  if (schema.minimum !== undefined) notes.push(`min ${schema.minimum}`);
  if (schema.maximum !== undefined) notes.push(`max ${schema.maximum}`);
  if (schema.minLength !== undefined && schema.minLength > 1) notes.push(`min length ${schema.minLength}`);
  if (schema.maxLength !== undefined) notes.push(`max length ${schema.maxLength}`);
  if (schema.minItems !== undefined) notes.push(`min ${schema.minItems} item${schema.minItems === 1 ? "" : "s"}`);
  if (schema.maxItems !== undefined) notes.push(`max ${schema.maxItems} items`);
  if (schema.default !== undefined) notes.push(`default ${JSON.stringify(schema.default)}`);
  return notes;
}

/** A short type name for a schema that is not expanded further. */
export function typeName(schema: Json): string {
  const s = deref(splitNullable(deref(schema)).schema);
  if (s.enum) return "enum";
  if (s.const !== undefined) return typeof s.const;
  if (s.type === "array") return `array<${typeName(s.items ?? {})}>`;
  if (s.oneOf || s.anyOf) return "object";
  return s.type ?? "any";
}

const variantLabel = (variant: Json): string | undefined => {
  const discriminator = Object.entries<Json>(variant.properties ?? {}).find(([, p]) => p.const !== undefined);
  return discriminator ? `${discriminator[0]} = ${JSON.stringify(discriminator[1].const)}` : undefined;
};

/**
 * Flattens a schema into one row per field, depth first, so it can be shown as a
 * table. Objects and arrays of objects are expanded in place; `oneOf` variants
 * are listed under their own label.
 */
export function flatten(input: Json, options: { path?: string; depth?: number; variant?: string } = {}): Row[] {
  const { path = "", depth = 0, variant } = options;
  const { schema: unwrapped } = splitNullable(deref(input));
  const schema = deref(unwrapped);
  const rows: Row[] = [];

  const variants: Json[] | undefined = schema.oneOf ?? schema.anyOf;
  if (variants) {
    for (const v of variants) {
      const resolved = deref(splitNullable(deref(v)).schema);
      rows.push(...flatten(resolved, { path, depth, variant: variantLabel(resolved) ?? variant }));
    }
    return rows;
  }

  if (schema.type === "array") {
    return flatten(schema.items ?? {}, { path: `${path}[]`, depth, variant });
  }

  const required = new Set<string>(schema.required ?? []);
  for (const [name, raw] of Object.entries<Json>(schema.properties ?? {})) {
    const here = path ? `${path}.${name}` : name;
    const { schema: bare, nullable } = splitNullable(deref(raw));
    const prop = deref(bare);
    const description: string | undefined = raw.description ?? prop.description;
    rows.push({
      path: here,
      depth: depth + 1,
      type: typeName(raw),
      required: required.has(name),
      nullable,
      ...(description ? { description } : {}),
      ...(prop.enum ? { values: prop.enum.map(String) } : {}),
      notes: notesOf(prop),
      ...(variant ? { variant } : {}),
    });
    const expandable =
      prop.type === "object" || prop.oneOf || prop.anyOf || (prop.type === "array" && deref(prop.items ?? {}).type === "object") ||
      (prop.type === "array" && (deref(prop.items ?? {}).oneOf || deref(prop.items ?? {}).anyOf));
    if (expandable && !(prop.type === "object" && !prop.properties && !prop.oneOf)) {
      rows.push(...flatten(prop, { path: here, depth: depth + 1, ...(variant ? { variant } : {}) }));
    }
  }
  return rows;
}

// ── Operations ──────────────────────────────────────────────────────────────

export interface Parameter {
  name: string;
  in: "path" | "query" | "header";
  required: boolean;
  description?: string;
  type: string;
  values?: string[];
  notes: string[];
}

export interface ResponseDoc {
  status: string;
  description: string;
  headers: { name: string; description: string }[];
  rows: Row[];
  example?: unknown;
}

export interface Operation {
  id: string;
  method: Method;
  path: string;
  summary: string;
  description?: string;
  tag: string;
  scope: string | null;
  parameters: Parameter[];
  request?: { rows: Row[]; example?: unknown };
  responses: ResponseDoc[];
}

const headerRef = (ref: string): Json => document.components.headers[ref.split("/").pop()!];

function toResponse(status: string, r: Json): ResponseDoc {
  const media = r.content?.["application/json"];
  return {
    status,
    description: r.description,
    headers: Object.entries<Json>(r.headers ?? {}).map(([name, h]) => ({
      name,
      description: (h.$ref ? headerRef(h.$ref) : h).description,
    })),
    rows: media?.schema ? flatten(media.schema) : [],
    ...(media?.example !== undefined ? { example: media.example } : {}),
  };
}

export const operations: Operation[] = Object.entries<Json>(document.paths)
  .filter(([path]) => path !== "/openapi.json")
  .flatMap(([path, item]) =>
    METHODS.filter((m) => item[m]).map((method): Operation => {
      const op = item[method];
      const media = op.requestBody?.content?.["application/json"];
      return {
        id: op.operationId,
        method,
        path,
        summary: op.summary,
        ...(op.description ? { description: op.description } : {}),
        tag: op.tags[0],
        scope: op.security?.[0]?.oauth2?.[0] ?? null,
        parameters: (op.parameters ?? []).map((p: Json): Parameter => {
          const { schema } = splitNullable(deref(p.schema));
          return {
            name: p.name,
            in: p.in,
            required: Boolean(p.required),
            ...(p.description ? { description: p.description } : {}),
            type: typeName(p.schema),
            ...(schema.enum ? { values: schema.enum.map(String) } : {}),
            notes: notesOf(schema),
          };
        }),
        ...(media
          ? { request: { rows: flatten(media.schema), ...(media.example !== undefined ? { example: media.example } : {}) } }
          : {}),
        responses: Object.entries<Json>(op.responses).map(([status, r]) => toResponse(status, r)),
      };
    }),
  );

export const tags: { name: string; description: string; operations: Operation[] }[] = (document.tags as Json[]).map(
  ({ name, description }) => ({ name, description, operations: operations.filter((o) => o.tag === name) }),
);

export const scopes: Record<string, string> = document.components.securitySchemes.oauth2.flows.authorizationCode.scopes;

export const webhookEvent = {
  summary: document.webhooks.event.post.summary as string,
  description: document.webhooks.event.post.description as string,
  rows: flatten(document.webhooks.event.post.requestBody.content["application/json"].schema),
  example: document.webhooks.event.post.requestBody.content["application/json"].example as unknown,
};

export const errorCodes: string[] = document.components.schemas.Error.properties.error.properties.code.enum;

// ── Samples ─────────────────────────────────────────────────────────────────

/** Values the curl samples use for path and query parameters. */
const SAMPLE_ARGS: Record<string, { path?: Record<string, string>; query?: Record<string, string> }> = {
  listTabs: { query: { includeDirect: "true" } },
  getTab: { path: { tabId: "tab_5Hj7cB2nQe" } },
  getTabLedger: { path: { tabId: "tab_5Hj7cB2nQe" }, query: { from: "2026-12-01", limit: "50" } },
  getExpense: { path: { expenseId: "exp_9Qk2mT7xVd" } },
  getSettlement: { path: { settlementId: "set_3Zp8wLn1Ra" } },
  listChanges: { query: { cursor: "184233" } },
  listWebhookDeliveries: { query: { limit: "20" } },
};

/** A runnable curl command for an operation. */
export function curl(op: Operation): string {
  const args = SAMPLE_ARGS[op.id] ?? {};
  const path = op.path.replace(/\{(\w+)\}/g, (_, name: string) => args.path?.[name] ?? `{${name}}`);
  const query = Object.entries(args.query ?? {})
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  const url = `${apiBase}${path}${query ? `?${query}` : ""}`;
  const lines = [`curl ${op.method === "get" ? "" : `-X ${op.method.toUpperCase()} `}"${url}"`.replace("curl  ", "curl ")];
  lines.push(`  -H "Authorization: Bearer $TAB_TOKEN"`);
  if (op.request?.example !== undefined) {
    lines.push(`  -H "Content-Type: application/json"`);
    lines.push(`  -d '${JSON.stringify(op.request.example)}'`);
  }
  return lines.join(" \\\n");
}

// ── Text ────────────────────────────────────────────────────────────────────

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Inline Markdown as HTML: `code`, **bold**, [text](url). Escapes everything else. */
export function inline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2">$1</a>');
}

/** The few Markdown blocks the descriptions use: paragraphs and `-` lists. */
export function blocks(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((chunk) => {
      const lines = chunk.split("\n");
      if (lines.every((l) => l.startsWith("- "))) {
        return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`;
      }
      return `<p>${inline(lines.join(" "))}</p>`;
    })
    .join("");
}

/** A URL-safe anchor for text, used for ids and the contents list. */
export const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
