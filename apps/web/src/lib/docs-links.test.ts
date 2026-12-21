import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { operations } from "./openapi";

const root = fileURLToPath(new URL("../content/docs/", import.meta.url));
const ids = globSync("*.mdx", { cwd: root }).map((f) => f.replace(/\.mdx$/, ""));
const pagePath = (id: string) => (id === "overview" ? "/docs/api" : `/docs/api/${id}`);
const known = new Set([
  ...ids.map(pagePath),
  "/docs/api/reference",
  "/docs/api/openapi.json",
  "/mcp",
]);
const anchors = new Set(operations.map((o) => o.id));

describe("API docs links", () => {
  for (const id of ids) {
    it(`${id}: internal links and endpoint anchors resolve`, () => {
      const text = readFileSync(`${root}${id}.mdx`, "utf8");
      for (const [, path, hash] of text.matchAll(/\]\((\/[^)#\s]*)(#[^)\s]*)?\)/g)) {
        expect(known.has(path!), `${id} links to unknown ${path}`).toBe(true);
        if (path === "/docs/api/reference" && hash) expect(anchors.has(hash.slice(1)), `${id}: ${hash}`).toBe(true);
      }
    });

    it(`${id}: has front matter the sidebar needs`, () => {
      const text = readFileSync(`${root}${id}.mdx`, "utf8");
      for (const key of ["title", "description", "order", "group", "updated"]) expect(text).toMatch(new RegExp(`^${key}:`, "m"));
    });
  }
});
