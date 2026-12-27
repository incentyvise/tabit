# Website (tabit.in)

Astro site built to plain HTML and served as static files by Cloudflare Workers. There is no server code.

```bash
pnpm dev:web      # from the repo root, http://localhost:3000
pnpm build:web    # writes apps/web/dist
pnpm start:web    # serves dist in Cloudflare's local runtime, with the real headers, redirects, and 404s
```

## Where things are

- `src/pages`: one file per page. `src/layouts/Base.astro` sets the title, canonical URL, and share tags.
- `src/lib/config.ts`: names and links. `src/lib/home-content.ts`: homepage copy, comparison table, FAQ.
- `src/content/pages`: guides and comparisons as MDX. The file path is the URL. Frontmatter holds the title, answer, `short` (the answer in a few words, shown on `/guides`), FAQ, related pages, signup `ref`, and the `group` and `order` that place it on `/guides` and in the footer. Set `updated` when you change one. `src/lib/links.test.ts` fails on broken links and on guides that few others link to. `guides/how-tab-works` describes the app itself: update it when the app changes. The plan behind these pages is in [`docs/seo/plan.md`](../../docs/seo/plan.md).
- `src/lib/competitors.ts`: what other apps offer. Every comparison table reads from it. Recheck the sources every quarter and move `checkedAt`.
- `src/lib/tools.ts`, `src/components/tools`, `src/lib/calculators.ts`: the calculators' copy, forms (Preact) and maths. The trip calculator imports `simplifyDebts` from `packages/shared/src`, so no package build is needed first.
- `src/content/blog`: posts as MDX. Set `updated` when you change one; it feeds the page, structured data, and sitemap.
- `src/pages/changelog.astro` and `changelog.xml.ts`: what's new, as a page and an RSS feed. Both read `packages/shared/src/changelog.ts`, which the app shows too.
- `src/pages/sitemap.xml.ts`: guides, tools and posts are added by themselves. Add other pages here, and update their `lastmod` when the content changes.
- `src/pages/og`: draws a share image for each guide, calculator and post from its heading. The homepage and support page use `public/opengraph.png`.
- `src/pages/llms.txt.ts`: summary for AI assistants. Guides, tools and posts are added by themselves.
- `src/styles/global.css`: long-form text and layout. Colours, fonts, corner radius, buttons, faces and the logo come from [`packages/design`](../../packages/design/README.md), shared with the app.
- `src/assets/app`: screenshots of the app. Guides show one with `<AppScreen />`. Retake them when those screens change.
- `public/downloads`: the roommate agreement. The Word file and the PDF have the same text, so change both.
- `public/_headers`: response headers.

## Deployment

Cloudflare Workers Builds deploys `main` and gives other branches a preview URL. Settings for the `tabit-web` Worker:

| Setting | Value |
| --- | --- |
| Root directory | `apps/web` |
| Build command | `pnpm build` |
| Deploy command | `pnpm exec wrangler deploy` |
| Build watch paths | `apps/web/*`, `packages/shared/src/*`, `packages/design/*`, `pnpm-lock.yaml` |
| Build variables | `PUBLIC_RYBBIT_SCRIPT_URL`, `PUBLIC_RYBBIT_SITE_ID` (both optional) |

Node comes from `.node-version` and pnpm from `packageManager` in `package.json`. `tabit.in` is attached to the Worker as a custom domain in the dashboard. `www.tabit.in` needs its own proxied DNS record and a Redirect Rule, because `_redirects` can't match on hostname.
