import { existsSync, globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { allTools } from "./tools";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, "utf8");
const inside = (folder: string) => globSync("**/*.mdx", { cwd: `${root}${folder}` }).map((file) => file.replace(/\.mdx$/, ""));

const guides = inside("src/content/pages").map((id) => {
  const text = read(`src/content/pages/${id}.mdx`);
  const related = [...(/^related:\n((?: {2}- .*\n)+)/m.exec(text)?.[1] ?? "").matchAll(/- (.+)/g)].map((match) => `/${match[1]}`);
  const inText = [...text.matchAll(/(?:\]\(|href: ")(\/[^)"#]*)/g)].map((match) => match[1]!);
  return { path: `/${id}`, links: new Set([...related, ...inText]) };
});
const toolPages = allTools.map(({ path }) => ({ path, text: read(`src/pages${path}.astro`) }));

const pages = new Set([
  "/",
  "/guides",
  "/tools",
  "/blog",
  "/changelog",
  "/support",
  ...guides.map(({ path }) => path),
  ...allTools.map(({ path }) => path),
  ...inside("src/content/blog").map((id) => `/blog/${id}`),
]);

describe("links between pages", () => {
  it.each(guides)("$path only links to pages that exist", ({ links }) => {
    const missing = [...links].filter((link) => !pages.has(link) && !existsSync(`${root}public${link}`));
    expect(missing).toEqual([]);
  });

  it.each(guides)("$path is linked from at least two other guides", ({ path }) => {
    expect(guides.filter((other) => other.path !== path && other.links.has(path)).length).toBeGreaterThanOrEqual(2);
  });

  it.each(guides.filter(({ path }) => path !== "/splitwise-alternative"))("$path links to the main guide", ({ links }) => {
    expect(links).toContain("/splitwise-alternative");
  });

  it.each(toolPages)("$path links to a guide that exists", ({ text }) => {
    const links = [...text.matchAll(/path: "(\/[^"]+)"/g)].map((match) => match[1]!);
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((link) => !pages.has(link))).toEqual([]);
  });
});
