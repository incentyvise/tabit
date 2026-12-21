import { describe, expect, test } from "vitest";
import { signWebhook, verifyWebhookSignature } from "./webhook-sign.js";

// The documented test vector (docs/webhooks.md).
const SECRET = "whsec_test_secret_0123456789";
const T = 1766308500;
const BODY =
  '{"id":"evt_01HZX","type":"tab.changed","tabId":"tab_abc123","cursor":"184243","occurredAt":"2026-12-21T09:15:00Z"}';
const SIG = "t=1766308500,v1=5e543e424af2224888c33e97bb715e3314a162d7e2768136f398a36c924021fb";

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
