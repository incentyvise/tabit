import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { sendWebhook, resolvePublicAddress } from "./webhook-send.js";
import { verifyWebhookSignature } from "./webhook-sign.js";

let server: http.Server;
let port: number;
let hits: Array<{ url: string; headers: http.IncomingHttpHeaders; body: string }>;
let respond: (req: http.IncomingMessage, res: http.ServerResponse) => void;

beforeEach(async () => {
  hits = [];
  respond = (_req, res) => res.writeHead(200).end("ok");
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      hits.push({ url: req.url ?? "", headers: req.headers, body });
      respond(req, res);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
});
afterEach(() => new Promise<void>((r) => server.close(() => r())));

const base = () => ({
  url: `http://127.0.0.1:${port}/hook?token=abc`,
  secret: "whsec_s",
  body: '{"type":"ping"}',
  eventId: "evt_1",
  deliveryId: "dlv_1",
  allowLoopback: true,
});

describe("sendWebhook", () => {
  test("posts a signed body with the documented headers", async () => {
    const out = await sendWebhook(base());
    expect(out.kind).toBe("ok");
    const h = hits[0]!;
    expect(h.url).toBe("/hook?token=abc");
    expect(h.headers["tab-event-id"]).toBe("evt_1");
    expect(h.headers["tab-delivery-id"]).toBe("dlv_1");
    expect(verifyWebhookSignature("whsec_s", h.headers["tab-signature"] as string, h.body)).toBe(true);
  });
  test("410 means gone", async () => {
    respond = (_q, res) => res.writeHead(410).end();
    expect((await sendWebhook(base())).kind).toBe("gone");
  });
  test("5xx is retryable", async () => {
    respond = (_q, res) => res.writeHead(503).end();
    const out = await sendWebhook(base());
    expect(out).toMatchObject({ kind: "retry", statusCode: 503 });
  });
  test("redirects are not followed", async () => {
    const other = http.createServer((_q, res) => res.writeHead(200).end());
    await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
    const otherPort = (other.address() as AddressInfo).port;
    let otherHits = 0;
    other.on("request", () => otherHits++);
    respond = (_q, res) => res.writeHead(302, { location: `http://127.0.0.1:${otherPort}/x` }).end();
    const out = await sendWebhook(base());
    expect(out).toMatchObject({ kind: "retry", statusCode: 302 });
    expect(otherHits).toBe(0);
    await new Promise((r) => other.close(r));
  });
  test("refuses loopback unless allowed", async () => {
    const out = await sendWebhook({ ...base(), allowLoopback: false });
    expect(out.kind).toBe("retry");
    expect(hits).toHaveLength(0);
  });
  test("refuses a hostname that resolves to a private address, and never connects", async () => {
    const out = await sendWebhook({
      ...base(),
      url: `http://rebind.example:${port}/`,
      allowLoopback: false,
      resolve: async () => [{ address: "169.254.169.254", family: 4 }],
    });
    expect(out).toMatchObject({ kind: "retry", error: "destination address is not allowed" });
    expect(hits).toHaveLength(0);
  });
  test("refuses when any resolved address is private", async () => {
    await expect(
      resolvePublicAddress("mixed.example", {
        resolve: async () => [
          { address: "8.8.8.8", family: 4 },
          { address: "10.0.0.5", family: 4 },
        ],
      }),
    ).rejects.toThrow();
  });
  test("connects to the vetted address, not a second lookup", async () => {
    // The hostname does not exist; the pinned lookup still reaches our server.
    const out = await sendWebhook({
      ...base(),
      url: `http://pinned.localhost:${port}/`,
      resolve: async () => [{ address: "127.0.0.1", family: 4 }],
    });
    expect(out.kind).toBe("ok");
    expect(hits).toHaveLength(1);
  });
  test("an unresponsive receiver times out", async () => {
    respond = () => {}; // never answers
    const out = await sendWebhook(base());
    expect(out).toMatchObject({ kind: "retry", error: "timed out" });
  }, 10_000);
});

describe("DNS deadline", () => {
  test("a resolver that never answers fails within the 5 s budget", async () => {
    const started = Date.now();
    const out = await sendWebhook({
      url: "https://slow.example.com/hook",
      secret: "s",
      body: "{}",
      eventId: "e",
      deliveryId: "d",
      resolve: () => new Promise(() => {}),
    });
    expect(out.kind).toBe("retry");
    expect(out.kind === "retry" && out.error).toMatch(/timed out/);
    expect(Date.now() - started).toBeLessThan(7000);
  }, 10_000);

  test("a 2xx response body is returned (for the ownership challenge)", async () => {
    respond = (_req, res) => {
      res.setHeader("content-type", "application/json");
      res.end('{"challenge":"abc"}');
    };
    const out = await sendWebhook({
      url: `http://127.0.0.1:${port}/hook`,
      secret: "s",
      body: "{}",
      eventId: "e",
      deliveryId: "d",
      allowLoopback: true,
    });
    expect(out.kind === "ok" && out.body).toBe('{"challenge":"abc"}');
  });
});
