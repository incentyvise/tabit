import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Signing secrets are encrypted at rest (Tab has to sign with them, so they
 * can't be hashed). AES-256-GCM, key from `WEBHOOK_SECRET_ENCRYPTION_KEY`
 * (any string; hashed to 32 bytes). In production the key is required.
 * Outside production a key derived from `BETTER_AUTH_SECRET` (or a fixed dev
 * value) is used so local setups work without configuration.
 */
function keyBytes(): Buffer {
  const configured = process.env.WEBHOOK_SECRET_ENCRYPTION_KEY?.trim();
  if (configured) return createHash("sha256").update(`tab-webhook:${configured}`).digest();
  if (process.env.NODE_ENV === "production") {
    throw new Error("WEBHOOK_SECRET_ENCRYPTION_KEY is required in production");
  }
  const fallback = process.env.BETTER_AUTH_SECRET ?? "tab-dev-webhook-secret-key";
  return createHash("sha256").update(`tab-webhook-dev:${fallback}`).digest();
}

const b64 = (b: Buffer) => b.toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url");

/** A new signing secret: `whsec_` + 32 random bytes. */
export function generateWebhookSecret(): string {
  return `whsec_${b64(randomBytes(32))}`;
}

export function encryptWebhookSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${b64(iv)}:${b64(cipher.getAuthTag())}:${b64(ct)}`;
}

export function decryptWebhookSecret(stored: string): string {
  const [version, iv, tag, ct] = stored.split(":");
  if (version !== "v1" || !iv || !tag || !ct) throw new Error("Unrecognised webhook secret format");
  const decipher = createDecipheriv("aes-256-gcm", keyBytes(), unb64(iv));
  decipher.setAuthTag(unb64(tag));
  return Buffer.concat([decipher.update(unb64(ct)), decipher.final()]).toString("utf8");
}

/** True when the key comes from the dev fallback, which production never uses. */
export function webhookUsesDevKey(): boolean {
  return process.env.NODE_ENV !== "production" && !process.env.WEBHOOK_SECRET_ENCRYPTION_KEY?.trim();
}
