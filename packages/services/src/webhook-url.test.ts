import { describe, expect, test } from "vitest";
import { hostOwnedBy, isForbiddenIp, registeredHosts, validateWebhookUrl } from "./webhook-url.js";

const prod = { allowedHosts: ["munzer.app", "localhost"], production: true };
const dev = { ...prod, production: false };

describe("validateWebhookUrl", () => {
  test("accepts https on an owned host or subdomain", () => {
    expect(validateWebhookUrl("https://munzer.app/hooks/tab", prod).ok).toBe(true);
    expect(validateWebhookUrl("https://api.munzer.app/hooks", prod).ok).toBe(true);
  });
  test("rejects http in production, even for localhost", () => {
    expect(validateWebhookUrl("http://munzer.app/x", prod).ok).toBe(false);
    expect(validateWebhookUrl("http://localhost:4000/x", prod).ok).toBe(false);
  });
  test("allows http localhost, 127.0.0.1 and [::1] outside production", () => {
    for (const u of ["http://localhost:4000/x", "http://127.0.0.1:4000/x", "http://[::1]:4000/x"]) {
      expect(validateWebhookUrl(u, dev).ok).toBe(true);
    }
  });
  test("rejects hosts the client doesn't own", () => {
    expect(validateWebhookUrl("https://evil.com/x", prod).ok).toBe(false);
    expect(validateWebhookUrl("https://notmunzer.app/x", prod).ok).toBe(false);
    expect(validateWebhookUrl("https://munzer.app.evil.com/x", prod).ok).toBe(false);
  });
  test("rejects IP literals, credentials, other schemes and junk", () => {
    expect(validateWebhookUrl("https://203.0.113.9/x", prod).ok).toBe(false);
    expect(validateWebhookUrl("https://user:pw@munzer.app/x", prod).ok).toBe(false);
    expect(validateWebhookUrl("ftp://munzer.app/x", prod).ok).toBe(false);
    expect(validateWebhookUrl("not a url", prod).ok).toBe(false);
  });
});

describe("hosts", () => {
  test("hostOwnedBy matches equal or subdomain only", () => {
    expect(hostOwnedBy("a.b.munzer.app", ["munzer.app"])).toBe(true);
    expect(hostOwnedBy("xmunzer.app", ["munzer.app"])).toBe(false);
  });
  test("registeredHosts reads redirect URIs and uri, skipping custom schemes", () => {
    expect(
      registeredHosts({ redirectUris: ["https://munzer.app/cb", "com.app:/cb"], uri: "https://www.munzer.app" }).sort(),
    ).toEqual(["munzer.app", "www.munzer.app"]);
  });
});

describe("isForbiddenIp", () => {
  test.each([
    "10.0.0.1", "127.0.0.1", "127.8.8.8", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.168.1.1",
    "100.64.0.1", "100.127.255.255", "0.0.0.0", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fc00::1", "fd00:ec2::254", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1",
    "::ffff:169.254.169.254", "::ffff:7f00:1", "64:ff9b::a00:1", "2001:db8::1",
  ])("refuses %s", (ip) => expect(isForbiddenIp(ip)).toBe(true));
  test.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])(
    "allows public %s",
    (ip) => expect(isForbiddenIp(ip)).toBe(false),
  );
});
