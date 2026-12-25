import { fileURLToPath } from "node:url";

/** The hosted API, as the published documentation shows it. */
export const OPENAPI_BASE_URL = "https://app.tabit.in";

/** Where the website reads the OpenAPI document from. Regenerate with `pnpm --filter api openapi:generate`. */
export const OPENAPI_SNAPSHOT = fileURLToPath(new URL("../../../web/src/data/openapi.json", import.meta.url));
