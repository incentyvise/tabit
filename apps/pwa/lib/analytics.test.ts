import { afterEach, describe, expect, test, vi } from "vitest";
import { apiEndpoint, safeQuery, safeReferrer } from "./analytics";

describe("analytics sanitising", () => {
  test("drops everything but attribution params", () => {
    expect(safeQuery("?type=tab&token=secret&sig=abc&ref=landing-hero")).toBe("?ref=landing-hero");
    expect(safeQuery("?callbackURL=%2Finvite%3Ftoken%3Dsecret")).toBe("");
  });

  test("referrer is reduced to another site's origin", () => {
    const own = "https://app.example.com";
    expect(safeReferrer("https://mail.example.org/u/0?token=x", own)).toBe("https://mail.example.org/");
    expect(safeReferrer("https://app.example.com/invite?token=x", own)).toBe("");
    expect(safeReferrer("", own)).toBe("");
  });

  test("endpoints come from the script URL", () => {
    const script = "https://app.rybbit.io/api/script.js?siteId=1";
    expect(apiEndpoint(script, "track")).toBe("https://app.rybbit.io/api/track");
    expect(apiEndpoint(script, "identify")).toBe("https://app.rybbit.io/api/identify");
    expect(apiEndpoint("nope", "track")).toBeNull();
  });
});

describe("identifying", () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response()));
  const storage = new Map<string, string>();
  const bodies = () =>
    (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => ({
      url,
      ...JSON.parse(init.body as string),
    }));

  async function load() {
    vi.resetModules();
    vi.stubEnv("VITE_RYBBIT_SCRIPT_URL", "https://r.example/api/script.js");
    vi.stubEnv("VITE_RYBBIT_SITE_ID", "site");
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { language: "en", userAgent: "" });
    vi.stubGlobal("window", {
      location: new URL("https://app.example.com/"),
      screen: { width: 1, height: 1 },
    });
    vi.stubGlobal("document", { referrer: "" });
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    });
    return import("./analytics");
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockClear();
    storage.clear();
  });

  test("identifies once, then tags events until sign-out", async () => {
    const { forgetUser, identifyUser, trackPageview } = await load();
    trackPageview("/login");
    identifyUser("a@example.com");
    identifyUser("a@example.com");
    trackPageview("/tabs");
    forgetUser();
    trackPageview("/welcome");

    expect(bodies()).toEqual([
      expect.not.objectContaining({ user_id: expect.anything() }),
      { url: "https://r.example/api/identify", site_id: "site", user_id: "a@example.com", traits: {}, is_new_identify: true },
      expect.objectContaining({ url: "https://r.example/api/track", user_id: "a@example.com" }),
      expect.not.objectContaining({ user_id: expect.anything() }),
    ]);
    expect(storage.size).toBe(0);
  });

  test("a returning user is known before the session loads", async () => {
    (await load()).identifyUser("a@example.com");
    fetchMock.mockClear();
    (await load()).trackPageview("/");
    expect(bodies()[0]).toMatchObject({ user_id: "a@example.com" });
  });

  test("traits are sent again only when they change", async () => {
    const { identifyUser } = await load();
    identifyUser("a@example.com", { friends: 1 });
    identifyUser("a@example.com", { friends: 1 });
    identifyUser("a@example.com", { friends: 2 });
    expect(bodies()).toMatchObject([
      { traits: { friends: 1 }, is_new_identify: true },
      { traits: { friends: 2 }, is_new_identify: false },
    ]);
  });
});
