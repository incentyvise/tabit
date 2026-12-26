const EXAMPLE_SECRETS = new Set([
  "your_secret_min_32_chars_long",
  "dev_secret_min_32_characters_long",
]);

/** What's wrong with a production server's settings. Errors stop it from starting. */
export function findEnvProblems(env: NodeJS.ProcessEnv): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (env.NODE_ENV !== "production") return { errors, warnings };
  const get = (name: string) => env[name]?.trim() || undefined;

  if (!get("DATABASE_URL")) errors.push("DATABASE_URL is missing: the PostgreSQL connection string.");

  const publicUrl = get("PUBLIC_URL");
  if (!publicUrl) {
    errors.push("PUBLIC_URL is missing: the address people open, such as https://app.example.com.");
  } else if (!/^https?:\/\/[^/]+\/*$/.test(publicUrl)) {
    errors.push("PUBLIC_URL must be an address with no path, such as https://app.example.com.");
  }

  const secret = get("BETTER_AUTH_SECRET");
  if (!secret) {
    errors.push("BETTER_AUTH_SECRET is missing. Create one with: openssl rand -base64 32");
  } else if (EXAMPLE_SECRETS.has(secret)) {
    errors.push("BETTER_AUTH_SECRET is still the example value. Create one with: openssl rand -base64 32");
  } else if (secret.length < 32) {
    warnings.push("BETTER_AUTH_SECRET is shorter than 32 characters.");
  }

  if (get("SMTP_HOST")) {
    if (!get("EMAIL_FROM")) errors.push("EMAIL_FROM is required when SMTP_HOST is set.");
  } else if (!get("SEQUENZY_API_KEY")) {
    warnings.push("No email provider is set (SMTP_HOST), so sign-in codes are printed in this log.");
  }

  const vapidSubject = get("VAPID_SUBJECT");
  if (vapidSubject && !(/^(https|mailto):./i.test(vapidSubject) && URL.canParse(vapidSubject))) {
    errors.push("VAPID_SUBJECT must start with mailto: or https:, such as mailto:you@example.com.");
  }

  if (!get("WEBHOOK_SECRET_ENCRYPTION_KEY")) {
    warnings.push("WEBHOOK_SECRET_ENCRYPTION_KEY is missing, so apps can't register webhooks.");
  }
  return { errors, warnings };
}
