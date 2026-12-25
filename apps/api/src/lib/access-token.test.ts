import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ legacy: "https://api.tab.test" as string | null }));

vi.mock("auth", () => ({
  auth: {},
  getApiBaseUrl: () => "https://app.tab.test",
  getLegacyApiUrl: () => env.legacy,
  getMcpResource: () => "https://app.tab.test/api/mcp",
  getLegacyMcpResource: () => (env.legacy ? `${env.legacy}/mcp` : null),
  issuerFor: (origin: string) => `${origin}/api/auth`,
  resourceMetadataUrl: (resource: string) => {
    const url = new URL(resource);
    return `${url.origin}/.well-known/oauth-protected-resource${url.pathname}`;
  },
}));

// Each handler reports which (issuer, resource) pair would have verified the token.
vi.mock("@better-auth/mcp", () => ({
  requireMcpAuth:
    (_auth: unknown, _handler: unknown, opts: { issuer: string; resource: string }) =>
    async () =>
      Response.json({ issuer: opts.issuer, resource: opts.resource }),
}));

const {
  acceptedIssuers,
  createTokenVerifier,
  isLegacyHost,
  metadataUrlForRequest,
  peekTokenClaims,
  pickVerification,
} = await import("./access-token.js");

const NEW_ISS = "https://app.tab.test/api/auth";
const OLD_ISS = "https://api.tab.test/api/auth";
const NEW_RES = "https://app.tab.test/api/mcp";
const OLD_RES = "https://api.tab.test/mcp";

function jwt(claims: Record<string, unknown>): string {
  const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${part({ alg: "EdDSA" })}.${part(claims)}.sig`;
}

function request(url: string, token?: string, host?: string): Request {
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (host) headers.set("host", host);
  return new Request(url, { headers });
}

beforeEach(() => {
  env.legacy = "https://api.tab.test";
});

describe("peekTokenClaims", () => {
  it("reads the payload of a bearer or DPoP JWT", () => {
    const token = jwt({ iss: NEW_ISS, aud: NEW_RES });
    expect(peekTokenClaims(request("https://x/", token))).toEqual({ iss: NEW_ISS, aud: NEW_RES });
    const dpop = new Request("https://x/", { headers: { authorization: `DPoP ${token}` } });
    expect(peekTokenClaims(dpop)).toEqual({ iss: NEW_ISS, aud: NEW_RES });
  });

  it("returns nothing for a missing or malformed token", () => {
    expect(peekTokenClaims(request("https://x/"))).toEqual({});
    expect(peekTokenClaims(request("https://x/", "not-a-jwt"))).toEqual({});
    expect(peekTokenClaims(request("https://x/", "a.%%%.c"))).toEqual({});
  });
});

describe("pickVerification", () => {
  const opts = { issuers: [NEW_ISS, OLD_ISS], resources: [NEW_RES, OLD_RES] };

  it("uses the token's own issuer and resource when accepted", () => {
    expect(pickVerification({ iss: OLD_ISS, aud: OLD_RES }, opts, NEW_RES)).toEqual({
      issuer: OLD_ISS,
      resource: OLD_RES,
    });
    expect(pickVerification({ iss: NEW_ISS, aud: [OLD_RES] }, opts, NEW_RES)).toEqual({
      issuer: NEW_ISS,
      resource: OLD_RES,
    });
  });

  it("falls back to the first issuer and the challenge resource for unknown values", () => {
    expect(pickVerification({ iss: "https://evil/api/auth", aud: "https://evil" }, opts, OLD_RES)).toEqual({
      issuer: NEW_ISS,
      resource: OLD_RES,
    });
    expect(pickVerification({}, opts, "https://elsewhere")).toEqual({ issuer: NEW_ISS, resource: NEW_RES });
  });
});

describe("createTokenVerifier", () => {
  const handler = vi.fn();

  it("verifies a legacy token against the legacy pair on /mcp", async () => {
    const verify = createTokenVerifier(handler, {
      issuers: acceptedIssuers(),
      resources: [OLD_RES],
      challengeResource: () => OLD_RES,
    });
    const res = await verify(request("https://api.tab.test/mcp", jwt({ iss: OLD_ISS, aud: OLD_RES })));
    expect(await res.json()).toEqual({ issuer: OLD_ISS, resource: OLD_RES });
  });

  it("never verifies a legacy-resource token as /api/mcp's resource", async () => {
    const verify = createTokenVerifier(handler, {
      issuers: [NEW_ISS],
      resources: [NEW_RES],
      challengeResource: () => NEW_RES,
    });
    // The real verifier then rejects it: its `aud` doesn't match NEW_RES.
    const res = await verify(request("https://app.tab.test/api/mcp", jwt({ iss: OLD_ISS, aud: OLD_RES })));
    expect(await res.json()).toEqual({ issuer: NEW_ISS, resource: NEW_RES });
  });
});

describe("legacy host", () => {
  it("is matched by Host header", () => {
    expect(isLegacyHost(request("http://localhost:3001/mcp", undefined, "api.tab.test"))).toBe(true);
    expect(isLegacyHost(request("http://localhost:3001/mcp", undefined, "app.tab.test"))).toBe(false);
  });

  it("points challenges at the resource of the host", () => {
    expect(metadataUrlForRequest(request("http://x/api/v1/me", undefined, "api.tab.test"))).toBe(
      "https://api.tab.test/.well-known/oauth-protected-resource/mcp",
    );
    expect(metadataUrlForRequest(request("http://x/api/v1/me", undefined, "app.tab.test"))).toBe(
      "https://app.tab.test/.well-known/oauth-protected-resource/api/mcp",
    );
  });

  it("is off without LEGACY_API_URL", () => {
    env.legacy = null;
    expect(isLegacyHost(request("http://x/mcp", undefined, "api.tab.test"))).toBe(false);
    expect(acceptedIssuers()).toEqual([NEW_ISS]);
  });
});
