import { afterEach, describe, expect, test } from "vitest";
import { decryptWebhookSecret, encryptWebhookSecret, generateWebhookSecret } from "./webhook-crypto.js";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

describe("webhook secret encryption", () => {
  test("round-trips and never stores plaintext", () => {
    process.env.WEBHOOK_SECRET_ENCRYPTION_KEY = "k1";
    const s = generateWebhookSecret();
    const enc = encryptWebhookSecret(s);
    expect(enc).not.toContain(s);
    expect(decryptWebhookSecret(enc)).toBe(s);
    expect(encryptWebhookSecret(s)).not.toBe(enc); // fresh IV each time
  });
  test("a different key cannot decrypt", () => {
    process.env.WEBHOOK_SECRET_ENCRYPTION_KEY = "k1";
    const enc = encryptWebhookSecret("secret");
    process.env.WEBHOOK_SECRET_ENCRYPTION_KEY = "k2";
    expect(() => decryptWebhookSecret(enc)).toThrow();
  });
  test("production requires a key", () => {
    delete process.env.WEBHOOK_SECRET_ENCRYPTION_KEY;
    (process.env as Record<string, string>).NODE_ENV = "production";
    expect(() => encryptWebhookSecret("x")).toThrow(/WEBHOOK_SECRET_ENCRYPTION_KEY/);
  });
});
