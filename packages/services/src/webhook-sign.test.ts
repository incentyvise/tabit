import { describe, expect, test } from "vitest";
import { signWebhook, verifyWebhookSignature } from "./webhook-sign.js";

// The documented test vector (docs/webhooks.md).
const SECRET = "whsec_test_secret_0123456789";
const T = 1766308500;
const BODY =
  '{"id":"evt_3f9a1c0b7d2e4a6f8b1c5d9e","type":"expense.updated","createdAt":"2026-12-21T09:15:01.000Z","data":{"tabId":"tab_abc123","entityId":"exp_9","version":"9f2c4e1a7b3d5f60"}}';
const SIG = "t=1766308500,v1=f45fbc6537b52633dba280509c615a6e8acf50dbbde80a7020fb20588ac87fb3";

describe("webhook signature", () => {
  test("matches the documented vector", () => {
    expect(signWebhook(SECRET, BODY, T)).toBe(SIG);
  });
  test("verifies within tolerance", () => {
    expect(verifyWebhookSignature(SECRET, SIG, BODY, T + 10)).toBe(true);
    expect(verifyWebhookSignature(SECRET, SIG, BODY, T + 299)).toBe(true);
  });
  test("rejects stale or future timestamps", () => {
    expect(verifyWebhookSignature(SECRET, SIG, BODY, T + 301)).toBe(false);
    expect(verifyWebhookSignature(SECRET, SIG, BODY, T - 301)).toBe(false);
  });
  test("rejects a changed body, wrong secret and malformed headers", () => {
    expect(verifyWebhookSignature(SECRET, SIG, BODY + " ", T)).toBe(false);
    expect(verifyWebhookSignature("other", SIG, BODY, T)).toBe(false);
    expect(verifyWebhookSignature(SECRET, "garbage", BODY, T)).toBe(false);
    expect(verifyWebhookSignature(SECRET, null, BODY, T)).toBe(false);
    expect(verifyWebhookSignature(SECRET, "t=1766308500,v1=abcd", BODY, T)).toBe(false);
  });
});
