import { envValue } from "./env.js";

/** The PWA and admin dev servers. Never trusted in production. */
const DEV_ORIGINS = ["http://localhost:3003", "http://localhost:3004"];

export function parseCorsOrigins(...sources: (string | undefined)[]): string[] {
  const origins = sources
    .flatMap((source) => (source ?? "").split(","))
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  return [...new Set(origins)];
}

/** Origins that may call the API with the session cookie (CORS and Better Auth). */
export function resolveTrustedOrigins(): string[] {
  return parseCorsOrigins(
    envValue("PUBLIC_URL"),
    envValue("PWA_URL"),
    envValue("CORS_ORIGIN"),
    envValue("BETTER_AUTH_TRUSTED_ORIGINS"),
    envValue("ADMIN_URL"),
    ...(process.env.NODE_ENV === "production" ? [] : DEV_ORIGINS),
  );
}
