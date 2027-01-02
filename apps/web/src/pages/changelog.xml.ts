import type { APIRoute } from "astro";
import { CHANGELOG } from "@shared/changelog";
import { site } from "@/lib/config";

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** The changelog as an RSS feed, with one item per day. */
export const GET: APIRoute = () => {
  const page = new URL("/changelog", site.url).href;
  const items = CHANGELOG.map(({ date, changes, fixes = [] }) => {
    const html = [
      ...changes.map(({ title, text }) => `<h2>${escape(title)}</h2><p>${escape(text)}</p>`),
      ...(fixes.length > 0 ? [`<h2>Fixed</h2><ul>${fixes.map((fix) => `<li>${escape(fix)}</li>`).join("")}</ul>`] : []),
    ].join("");
    const title = changes.map((change) => change.title).join(", ") || "Fixes";
    return [
      "    <item>",
      `      <title>${escape(title)}</title>`,
      `      <link>${page}#${date}</link>`,
      `      <guid isPermaLink="false">tab-changelog-${date}</guid>`,
      `      <pubDate>${new Date(date).toUTCString()}</pubDate>`,
      `      <description>${escape(html)}</description>`,
      "    </item>",
    ].join("\n");
  });

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>What's new in Tab</title>
    <link>${page}</link>
    <description>New features and fixes in Tab, newest first.</description>
    <language>en</language>
    <atom:link href="${page}.xml" rel="self" type="application/rss+xml" />
${items.join("\n")}
  </channel>
</rss>
`;
  return new Response(body, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
};
