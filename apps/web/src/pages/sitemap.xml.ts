import type { APIRoute } from "astro";
import { CHANGELOG } from "@shared/changelog";
import { getPosts, isoDate } from "@/lib/blog";
import { privacyUpdated, site } from "@/lib/config";
import { docPath, getDocs, referencePath } from "@/lib/docs";
import { getGuides, lastChanged } from "@/lib/guides";
import { allTools } from "@/lib/tools";

/** Update a date when that page's content changes, not on every build. */
const pages = [
  { path: "/", lastmod: "2026-12-25" },
  { path: "/support", lastmod: "2026-12-17" },
  { path: "/privacy", lastmod: privacyUpdated },
];

interface Entry {
  path: string;
  lastmod: string;
}

/** A list page changes when the newest page on it does. */
const withIndex = (path: string, entries: Entry[]): Entry[] => {
  const newest = entries.map(({ lastmod }) => lastmod).sort().at(-1);
  return newest ? [{ path, lastmod: newest }, ...entries] : [];
};

export const GET: APIRoute = async () => {
  const posts = (await getPosts()).map((post) => ({
    path: `/blog/${post.id}`,
    lastmod: isoDate(post.data.updated ?? post.data.date),
  }));
  const guides = (await getGuides()).map((guide) => ({
    path: `/${guide.id}`,
    lastmod: isoDate(lastChanged(guide)),
  }));
  const docs = (await getDocs()).map((doc) => ({ path: docPath(doc.id), lastmod: isoDate(doc.data.updated) }));
  const tools = allTools.map(({ path, updated }) => ({ path, lastmod: updated }));
  const entries = [
    ...pages,
    ...withIndex("/guides", guides),
    ...withIndex("/tools", tools),
    ...docs,
    { path: referencePath, lastmod: "2026-12-21" },
    ...withIndex("/blog", posts),
    { path: "/changelog", lastmod: CHANGELOG[0]!.date },
  ];

  const body = entries
    .map(
      ({ path, lastmod }) =>
        `  <url><loc>${new URL(path, site.url).href}</loc><lastmod>${lastmod}</lastmod></url>`,
    )
    .join("\n");

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );
};
