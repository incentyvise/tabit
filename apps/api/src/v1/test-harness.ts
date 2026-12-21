import { Ajv2020 } from "ajv/dist/2020.js";
import { expect } from "vitest";
import { routes } from "./routes.js";
import { buildOpenApiDocument } from "./openapi.js";

type Json = Record<string, any>;

export const API = "https://api.tab.test";
export const doc = buildOpenApiDocument(routes, API) as Json;

const ajv = new Ajv2020({
  strict: false,
  allErrors: true,
  formats: {
    "date-time": /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/,
    uri: /^https?:\/\/\S+$/,
  },
});

/** Compiles the response schema of `operationId` for `status` from the *generated* OpenAPI document. */
function validatorFor(operationId: string, status: number) {
  for (const [path, item] of Object.entries<Json>(doc.paths)) {
    for (const [method, op] of Object.entries<Json>(item)) {
      if (op.operationId !== operationId) continue;
      const schema = op.responses?.[String(status)]?.content?.["application/json"]?.schema;
      if (!schema) throw new Error(`${method.toUpperCase()} ${path} documents no JSON body for ${status}`);
      return ajv.compile({ components: doc.components, ...schema });
    }
  }
  throw new Error(`Unknown operationId ${operationId}`);
}

/** Fails with the validator's complaints when `body` is not what the OpenAPI document promises. */
export function expectContract(operationId: string, status: number, body: unknown): void {
  const validate = validatorFor(operationId, status);
  const ok = validate(body);
  expect(ok, `${operationId} ${status} violates its schema:\n${JSON.stringify(validate.errors, null, 2)}\n${JSON.stringify(body, null, 2)}`).toBe(true);
}

/** An access token as the mocked OAuth layer understands it. */
export const token = (claims: { sub?: string; azp?: string; scope?: string } = {}) =>
  `Bearer ${Buffer.from(JSON.stringify({ sub: "u-me", azp: "client-1", scope: "tabs:read expenses:read webhooks:manage", ...claims })).toString("base64url")}`;

export const ALL_SCOPES = "tabs:read expenses:read webhooks:manage";
