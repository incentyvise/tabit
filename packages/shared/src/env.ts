/**
 * Addresses this server runs on, read from the environment. Compose passes a
 * variable nobody set as an empty string, so empty always counts as unset.
 */

export function envValue(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

export function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * Public origin of the app, which serves the PWA, the admin and every API
 * route under `/api`. `PUBLIC_URL` wins; `VITE_API_URL` and `VITE_BACKEND_URL`
 * are its old names.
 */
export function getPublicUrl(): string {
  return stripTrailingSlash(
    envValue("PUBLIC_URL") ??
      envValue("VITE_API_URL") ??
      envValue("VITE_BACKEND_URL") ??
      "http://localhost:3001",
  );
}

/** Where people open the app: sign-in, invite and notification links. */
export function getAppUrl(): string {
  const first = [envValue("PWA_URL"), envValue("PUBLIC_URL"), envValue("CORS_ORIGIN")]
    .flatMap((value) => value?.split(",") ?? [])
    .map((value) => value.trim())
    .find(Boolean);
  return stripTrailingSlash(first ?? "http://localhost:3003");
}
