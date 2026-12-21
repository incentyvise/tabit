import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { isForbiddenIp, isLoopbackHost } from "./webhook-url.js";
import { signWebhook } from "./webhook-sign.js";

export const WEBHOOK_TIMEOUT_MS = 5000;
export const WEBHOOK_MAX_RESPONSE_BYTES = 64 * 1024;

export type ResolvedAddress = { address: string; family: 4 | 6 };

export type SendOutcome =
  | { kind: "ok"; statusCode: number; durationMs: number; /** Up to 64 KB of the response. */ body?: string }
  /** 410 Gone: the receiver asked to stop. */
  | { kind: "gone"; statusCode: number; durationMs: number }
  /** Anything else: worth retrying. */
  | { kind: "retry"; statusCode: number | null; error: string; durationMs: number };

export type SendInput = {
  url: string;
  secret: string;
  /** The exact bytes that are signed and sent. */
  body: string;
  eventId: string;
  deliveryId: string;
  /** Loopback targets are allowed (non-production only). */
  allowLoopback?: boolean;
  /** Injected in tests. */
  resolve?: (host: string) => Promise<ResolvedAddress[]>;
  nowSec?: number;
};

async function defaultResolve(host: string): Promise<ResolvedAddress[]> {
  const rows = await dnsLookup(host, { all: true, verbatim: true });
  return rows.map((r) => ({ address: r.address, family: r.family as 4 | 6 }));
}

/**
 * Resolves the host once and refuses unless every address is public. The
 * returned address is the one to connect to (no second lookup).
 */
export async function resolvePublicAddress(
  hostname: string,
  opts: { allowLoopback?: boolean; resolve?: SendInput["resolve"] } = {},
): Promise<ResolvedAddress> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (isForbiddenIp(host) && !(opts.allowLoopback && isLoopbackHost(hostname))) {
      throw new Error("destination address is not allowed");
    }
    return { address: host, family: isIP(host) as 4 | 6 };
  }
  const addrs = await (opts.resolve ?? defaultResolve)(host);
  if (addrs.length === 0) throw new Error("host did not resolve");
  const allowLoop = opts.allowLoopback && isLoopbackHost(hostname);
  for (const a of addrs) {
    if (isForbiddenIp(a.address) && !allowLoop) {
      throw new Error("destination address is not allowed");
    }
  }
  return addrs[0]!;
}

/**
 * One signed POST. DNS is resolved here and vetted; the connection goes to
 * that exact address (the request's own lookup is pinned, TLS still verifies
 * the original hostname). Redirects are never followed, the whole exchange is
 * capped at 5 s, and at most 64 KB of the response is read.
 */
export async function sendWebhook(input: SendInput): Promise<SendOutcome> {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    return { kind: "retry", statusCode: null, error: "invalid url", durationMs: elapsed() };
  }

  let target: ResolvedAddress;
  let dnsTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    // The 5 s budget covers DNS too; a black-holed resolver must not hold a worker slot.
    target = await Promise.race([
      resolvePublicAddress(url.hostname, {
        allowLoopback: input.allowLoopback,
        resolve: input.resolve,
      }),
      new Promise<never>((_, reject) => {
        dnsTimer = setTimeout(() => reject(new Error("timed out resolving host")), WEBHOOK_TIMEOUT_MS);
      }),
    ]);
    clearTimeout(dnsTimer);
  } catch (e) {
    clearTimeout(dnsTimer);
    return {
      kind: "retry",
      statusCode: null,
      error: e instanceof Error ? e.message : String(e),
      durationMs: elapsed(),
    };
  }

  const t = input.nowSec ?? Math.floor(Date.now() / 1000);
  const signature = signWebhook(input.secret, input.body, t);
  const mod = url.protocol === "https:" ? https : http;

  return new Promise<SendOutcome>((resolve) => {
    let settled = false;
    const done = (o: SendOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(o);
    };
    const req = mod.request(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ""),
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(input.body),
          "user-agent": "Tab-Webhooks/1",
          "tab-event-id": input.eventId,
          "tab-delivery-id": input.deliveryId,
          "tab-signature": signature,
        },
        // Pin the vetted address; nothing is resolved again.
        lookup: ((_h: string, opts: { all?: boolean }, cb: (...a: unknown[]) => void) => {
          if (opts?.all) cb(null, [{ address: target.address, family: target.family }]);
          else cb(null, target.address, target.family);
        }) as never,
        // TLS must verify the hostname in the URL, not the pinned IP.
        servername: isIP(url.hostname) ? undefined : url.hostname,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        let read = 0;
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          read += chunk.length;
          if (read > WEBHOOK_MAX_RESPONSE_BYTES) res.destroy();
          else chunks.push(chunk);
        });
        const finish = () => {
          if (status >= 200 && status < 300) done({ kind: "ok", statusCode: status, durationMs: elapsed(), body: Buffer.concat(chunks).toString("utf8") });
          else if (status === 410) done({ kind: "gone", statusCode: status, durationMs: elapsed() });
          else {
            const redirect = status >= 300 && status < 400 ? " (redirects are not followed)" : "";
            done({
              kind: "retry",
              statusCode: status,
              error: `HTTP ${status}${redirect}`,
              durationMs: elapsed(),
            });
          }
        };
        res.on("end", finish);
        res.on("close", finish);
        res.on("error", finish);
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      done({ kind: "retry", statusCode: null, error: "timed out", durationMs: elapsed() });
    }, Math.max(1, WEBHOOK_TIMEOUT_MS - elapsed()));
    req.on("error", (e) =>
      done({ kind: "retry", statusCode: null, error: e.message || "connection failed", durationMs: elapsed() }),
    );
    req.end(input.body);
  });
}
