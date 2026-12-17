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
- `src/content/blog`: posts as MDX. Set `updated` when you change one; it feeds the page, structured data, and sitemap.
- `src/pages/sitemap.xml.ts`: add new pages here, and update `lastmod` when a page's content changes.
- `public/_headers`: response headers. `public/llms.txt`: summary for AI assistants.

## Deployment

Cloudflare Workers Builds deploys `main` and gives other branches a preview URL. Settings for the `tabit-web` Worker:

| Setting | Value |
| --- | --- |
| Root directory | `apps/web` |
| Build command | `pnpm build` |
| Deploy command | `pnpm exec wrangler deploy` |
| Build watch paths | `apps/web/*`, `pnpm-lock.yaml` |
| Build variables | `PUBLIC_RYBBIT_SCRIPT_URL`, `PUBLIC_RYBBIT_SITE_ID` (both optional) |

Node comes from `.node-version` and pnpm from `packageManager` in `package.json`. `tabit.in` is attached to the Worker as a custom domain in the dashboard. `www.tabit.in` needs its own proxied DNS record and a Redirect Rule, because `_redirects` can't match on hostname.
