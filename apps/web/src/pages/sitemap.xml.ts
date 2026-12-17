import type { APIRoute } from "astro";
import { getPosts, isoDate } from "@/lib/blog";
import { site } from "@/lib/config";

/** Update a date when that page's content changes, not on every build. */
const pages = [
  { path: "/", lastmod: "2026-12-17" },
  { path: "/support", lastmod: "2026-12-17" },
];

export const GET: APIRoute = async () => {
  const posts = (await getPosts()).map((post) => ({
    path: `/blog/${post.id}`,
    lastmod: isoDate(post.data.updated ?? post.data.date),
  }));
  const newest = posts.map((post) => post.lastmod).sort().at(-1);
  const entries = [
    ...pages,
    ...(newest ? [{ path: "/blog", lastmod: newest }] : []),
    ...posts,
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
