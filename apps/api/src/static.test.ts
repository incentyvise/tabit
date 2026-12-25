import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("./lib/logger.js", () => ({ log: vi.fn() }));
vi.mock("auth", () => ({ getApiBaseUrl: () => "https://app.tab.test", getLegacyApiUrl: () => null }));
const { retainAssets, staticHandler } = await import("./static.js");

const dir = mkdtempSync(path.join(tmpdir(), "tab-static-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function write(file: string, body: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, body);
}

const pwa = path.join(dir, "pwa");
const admin = path.join(dir, "admin");
const retained = path.join(dir, "retained");
write(path.join(pwa, "index.html"), "<html>pwa</html>");
write(path.join(pwa, "sw.js"), "sw");
write(path.join(pwa, "manifest.webmanifest"), "{}");
write(path.join(pwa, "icon-192x192.png"), "png");
write(path.join(pwa, "assets", "index-abc.js"), "js");
write(path.join(retained, "assets", "old-123.js"), "old js");
write(path.join(admin, "index.html"), "<html>admin</html>");
write(path.join(admin, "assets", "admin-xyz.js"), "admin js");

const app = new Hono();
app.get("/api/real", (c) => c.text("api"));
app.use(
  "*",
  staticHandler({
    spas: [
      { root: admin, base: "/admin", frameOptions: "DENY", referrerPolicy: "same-origin" },
      {
        root: pwa,
        base: "",
        frameOptions: "SAMEORIGIN",
        referrerPolicy: "strict-origin-when-cross-origin",
        // A trailing slash must not stop retained chunks from being found.
        retainedDir: `${retained}/`,
      },
    ],
    appOrigin: "https://app.tab.test",
    legacyHosts: ["api.tab.test"],
    adminHosts: ["admin.tab.test"],
  }),
);

const html = { accept: "text/html,application/xhtml+xml" };
const get = (p: string, headers: Record<string, string> = {}) => app.request(p, { headers });

describe("static serving", () => {
  it("serves the app shell fresh, with the HTML headers", async () => {
    const res = await get("/", html);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<html>pwa</html>");
    expect(res.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("never caches the service worker or the manifest", async () => {
    const sw = await get("/sw.js");
    expect(sw.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate");
    expect(sw.headers.get("content-type")).toContain("javascript");
    const manifest = await get("/manifest.webmanifest");
    expect(manifest.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate");
    expect(manifest.headers.get("content-type")).toBe("application/manifest+json");
  });

  it("caches hashed assets forever and other files for a day", async () => {
    expect((await get("/assets/index-abc.js")).headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect((await get("/admin/assets/admin-xyz.js")).headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    const icon = await get("/icon-192x192.png");
    expect(icon.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(icon.headers.get("content-type")).toBe("image/png");
  });

  it("serves chunks from earlier deploys", async () => {
    const res = await get("/assets/old-123.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("old js");
  });

  it("answers a missing chunk with an uncached 404, never the shell", async () => {
    const res = await get("/assets/nope.js", html);
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
  });

  it("falls back to each SPA's shell for page navigations", async () => {
    expect(await (await get("/tabs/x", html)).text()).toBe("<html>pwa</html>");
    const adminPage = await get("/admin/users", html);
    expect(await adminPage.text()).toBe("<html>admin</html>");
    expect(adminPage.headers.get("x-frame-options")).toBe("DENY");
    expect(await (await get("/admin", html)).text()).toBe("<html>admin</html>");
  });

  it("doesn't fall back for API paths or non-HTML requests", async () => {
    expect((await get("/api/nope", html)).status).toBe(404);
    expect(await (await get("/api/nope", html)).text()).not.toContain("pwa");
    expect((await get("/.well-known/nope", html)).status).toBe(404);
    expect((await get("/mcp", html)).status).toBe(404);
    expect((await get("/tabs/x", { accept: "application/json" })).status).toBe(404);
    expect(await (await get("/api/real")).text()).toBe("api");
  });

  it("refuses paths outside the build", async () => {
    const res = await get("/%2e%2e/retained/assets/old-123.js");
    expect(res.status).toBe(404);
  });

  it("answers HEAD without a body", async () => {
    const res = await app.request("/sw.js", { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
  });
});

describe("other hosts", () => {
  it("sends page loads on the old API host to the app", async () => {
    const res = await get("/tabs/x?a=1", { ...html, host: "api.tab.test" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://app.tab.test/tabs/x?a=1");
    expect(await (await get("/api/real", { host: "api.tab.test" })).text()).toBe("api");
  });

  it("serves only the admin on the admin host", async () => {
    const root = await get("/", { ...html, host: "admin.tab.test" });
    expect(root.status).toBe(302);
    expect(root.headers.get("location")).toBe("/admin/");
    expect(await (await get("/admin/users", { ...html, host: "admin.tab.test" })).text()).toBe(
      "<html>admin</html>",
    );
  });
});

describe("compression", () => {
  it("compresses text responses when asked", async () => {
    const big = new Hono();
    const { mountStatic } = await import("./static.js");
    write(path.join(dir, "big", "index.html"), `<html>${"x".repeat(5000)}</html>`);
    mountStatic(big, {
      spas: [{ root: path.join(dir, "big"), base: "", frameOptions: "DENY", referrerPolicy: "same-origin" }],
    });
    const res = await big.request("/", { headers: { ...html, "accept-encoding": "gzip" } });
    expect(res.headers.get("content-encoding")).toBe("gzip");
  });
});

describe("retainAssets", () => {
  it("copies current chunks and prunes old ones", async () => {
    const archive = path.join(dir, "archive");
    write(path.join(archive, "assets", "ancient.js"), "x");
    const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    utimesSync(path.join(archive, "assets", "ancient.js"), old, old);

    await retainAssets(pwa, archive, 14);

    expect(existsSync(path.join(archive, "assets", "index-abc.js"))).toBe(true);
    expect(existsSync(path.join(archive, "assets", "ancient.js"))).toBe(false);
  });
});
