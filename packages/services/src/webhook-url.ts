import { isIP } from "node:net";

/** IPv6 address as eight 16-bit groups, or null if it isn't one. */
function expandIPv6(ip: string): number[] | null {
  let s = ip.toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  if (isIP(s) !== 6) return null;
  // Dotted-quad tail (::ffff:1.2.3.4).
  const m = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (m) {
    const o = m[2]!.split(".").map(Number);
    s = `${m[1]}${((o[0]! << 8) | o[1]!).toString(16)}:${((o[2]! << 8) | o[3]!).toString(16)}`;
  }
  const [head, tail] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = tail === undefined ? [] : tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : 8 - h.length - t.length;
  const groups = [...h, ...Array(Math.max(fill, 0)).fill("0"), ...t].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => Number.isInteger(g)) ? groups : null;
}

function ipv4Forbidden(o: number[]): boolean {
  const [a, b, c] = o as [number, number, number, number];
  if (a === 0) return true; // "this" network
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local, incl. cloud metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF + TEST-NET-1
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // multicast, reserved, broadcast
  return false;
}

/** True for addresses a webhook must never be sent to. */
export function isForbiddenIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return ipv4Forbidden(ip.split(".").map(Number));
  if (v !== 6) return true; // not an IP: refuse
  const g = expandIPv6(ip);
  if (!g) return true;
  const embedded = (hi: number, lo: number) => [hi >> 8, hi & 255, lo >> 8, lo & 255];
  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  // IPv4-mapped (::ffff:a.b.c.d) and deprecated IPv4-compatible (::a.b.c.d)
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) {
    return ipv4Forbidden(embedded(g[6]!, g[7]!));
  }
  // NAT64 64:ff9b::/96
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) {
    return ipv4Forbidden(embedded(g[6]!, g[7]!));
  }
  if ((g[0]! & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local (incl. fd00:ec2::254)
  if ((g[0]! & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0]! & 0xff00) === 0xff00) return true; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if (g[0] === 0x2002) return ipv4Forbidden(embedded(g[1]!, g[2]!)); // 6to4
  return false;
}

export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1" || h === "[::1]" || h === "::1";
}

/** `host` is `allowed` or a subdomain of it. */
export function hostOwnedBy(host: string, allowedHosts: readonly string[]): boolean {
  const h = host.toLowerCase();
  return allowedHosts.some((a) => {
    const x = a.toLowerCase();
    return !!x && (h === x || h.endsWith(`.${x}`));
  });
}

/** Hostnames from a client's registered redirect URIs and its `uri`. */
export function registeredHosts(client: {
  redirectUris: readonly string[];
  uri: string | null;
}): string[] {
  const out = new Set<string>();
  for (const raw of [...client.redirectUris, client.uri]) {
    if (!raw) continue;
    try {
      const u = new URL(raw);
      if (u.hostname) out.add(u.hostname.toLowerCase());
    } catch {
      // custom schemes etc. have no usable host
    }
  }
  return [...out];
}

export type UrlCheck = { ok: true; url: URL } | { ok: false; error: string };

export type ValidateUrlOptions = {
  allowedHosts: readonly string[];
  production: boolean;
};

/**
 * Registration-time URL rules: https only (plain http to localhost outside
 * production), no credentials, and the host must belong to the client.
 * Delivery re-checks the resolved address; this check can't see DNS.
 */
export function validateWebhookUrl(raw: string, opts: ValidateUrlOptions): UrlCheck {
  if (typeof raw !== "string" || raw.length > 2048) return { ok: false, error: "url is missing or too long" };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: "url is not a valid URL" };
  }
  if (url.username || url.password) return { ok: false, error: "url must not contain credentials" };
  if (url.hash) url.hash = "";
  const host = url.hostname.toLowerCase();

  if (!opts.production && isLoopbackHost(host)) {
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return { ok: false, error: "url must use http or https" };
    }
    return { ok: true, url };
  }
  if (url.protocol !== "https:") return { ok: false, error: "url must use https" };
  if (isIP(host) || host.startsWith("[")) {
    return { ok: false, error: "url must use a domain name, not an IP address" };
  }
  if (!hostOwnedBy(host, opts.allowedHosts)) {
    return {
      ok: false,
      error:
        "url host must be, or be a subdomain of, a host registered for this app (its redirect URIs or website)",
    };
  }
  return { ok: true, url };
}
