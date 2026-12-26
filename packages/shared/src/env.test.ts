import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveTrustedOrigins } from "./cors.js";
import { getAppUrl, getPublicUrl } from "./env.js";

const NAMES = [
  "PUBLIC_URL", "VITE_API_URL", "VITE_BACKEND_URL", "PWA_URL", "CORS_ORIGIN",
  "BETTER_AUTH_TRUSTED_ORIGINS", "ADMIN_URL", "NODE_ENV",
];

function setEnv(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
}

// Compose passes unset variables as empty strings.
beforeEach(() => setEnv(Object.fromEntries(NAMES.map((name) => [name, ""]))));
afterEach(() => vi.unstubAllEnvs());

describe("server addresses", () => {
  it("uses PUBLIC_URL for everything when nothing else is set", () => {
    setEnv({ NODE_ENV: "production", PUBLIC_URL: "https://tab.example.com/" });
    expect(getPublicUrl()).toBe("https://tab.example.com");
    expect(getAppUrl()).toBe("https://tab.example.com");
    expect(resolveTrustedOrigins()).toEqual(["https://tab.example.com"]);
  });

  it("falls back to localhost, never to a hosted address", () => {
    expect(getPublicUrl()).toBe("http://localhost:3001");
    expect(getAppUrl()).toBe("http://localhost:3003");
  });

  it("trusts the dev servers only outside production", () => {
    setEnv({ NODE_ENV: "development" });
    expect(resolveTrustedOrigins()).toEqual(["http://localhost:3003", "http://localhost:3004"]);
    setEnv({ NODE_ENV: "production" });
    expect(resolveTrustedOrigins()).toEqual([]);
  });

  it("supports the app and admin on separate addresses", () => {
    setEnv({
      NODE_ENV: "production",
      PUBLIC_URL: "https://api.example.com",
      PWA_URL: "https://app.example.com",
      CORS_ORIGIN: "https://app.example.com, https://old.example.com/",
      ADMIN_URL: "https://admin.example.com",
    });
    expect(getAppUrl()).toBe("https://app.example.com");
    expect(resolveTrustedOrigins()).toEqual([
      "https://api.example.com",
      "https://app.example.com",
      "https://old.example.com",
      "https://admin.example.com",
    ]);
  });

  it("still reads the old names for PUBLIC_URL", () => {
    setEnv({ VITE_BACKEND_URL: "https://b.example.com" });
    expect(getPublicUrl()).toBe("https://b.example.com");
    setEnv({ VITE_API_URL: "https://a.example.com" });
    expect(getPublicUrl()).toBe("https://a.example.com");
  });
});
