# Plan: one app on app.tabit.in

Status: PR 1 merged and deployed (#39). PR 2 in review. The cutoff is not started; it is set for 1 February 2027 in the website docs.

## Goal

Run Tab It as one app at `https://app.tabit.in`, alongside the website at `tabit.in`:

| Path on app.tabit.in | What it serves |
| --- | --- |
| `/` and every other path | The PWA (static SPA) |
| `/admin/*` | The admin panel (static SPA) |
| `/api/auth/*` | Better Auth, including the OAuth server for MCP and REST clients |
| `/api/rpc/*` | oRPC for the PWA and admin |
| `/api/mcp` | MCP server |
| `/api/v1/*` | Public REST API |
| `/api/export/*` | Data export downloads |
| `/.well-known/*` | OAuth discovery (must stay at the root) |
| `/health` | Health check |

One container, one origin, and one Docker image, with Postgres behind it. There is no CORS and no cross-site cookie. Background jobs run inside the same process.

`api.tabit.in` keeps working for one month after PR 2 deploys, so MCP and REST clients connected to `https://api.tabit.in/mcp` and `https://api.tabit.in/api/v1` keep working without reconnecting.

The work ships in three steps:

1. **PR 1:** merge the workers app into the API.
2. **PR 2:** serve the PWA and admin from the API, move paths under `/api`, and add the one-month legacy support.
3. **Cutoff PR:** a month after PR 2 deploys, remove the legacy support and retire `api.tabit.in`.

## PR 1: merge workers into the API

The API process now runs the queue consumers, the crons and the webhook sweep. `apps/workers` is gone.

- `apps/api/src/background/index.ts` starts the notification, webhook fan-out and webhook delivery consumers. It also runs the 10-second webhook sweep and these crons:

  | Job | Schedule |
  | --- | --- |
  | Recurring expense tick | `*/15 * * * *` |
  | Webhook delivery prune | `17 3 * * *` |
  | KV prune | `*/10 * * * *` |
  | FX warm | `0 16 * * *`, Europe/Berlin |

  FX is also warmed once at startup.
- The crons and the sweep each take a Postgres advisory lock (`pg_try_advisory_lock`). A second process, such as an overlapping deploy, skips instead of running twice. Lock connections come from their own pool of 3, so a long job never takes connections from API requests.
- Queue consumers start only once their Postgres connection is ready, retrying with backoff from 1s to 30s. BullMQ 6.9 caches a failed first connect, and a worker that autoruns on one retries with no delay until the process runs out of memory. Every queue and worker also has an `error` listener, so a dropped connection is logged instead of crashing the API.
- `BACKGROUND_JOBS` controls what runs: unset or `all` runs everything (production), `queues` runs only the consumers (run-local and local dev on the shared database), and `off` runs nothing.
- Health: `/health` reports whether each consumer is running and returns 503 if one has stopped. The admin System page shows a Background jobs card and each scheduled job's last run and last error.
- `apps/api/src/index.ts` starts them after the server and stops them on SIGTERM or SIGINT. It then closes the realtime listener and exits, with a 15-second hard limit.
- Push delivery moved to `apps/api/src/background/push-delivery.ts`. The API now needs `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
- The API got a `test` script, so `pnpm test` runs its tests, including `v1.test.ts`.
- The admin System page no longer has a Workers card, and `WORKERS_HEALTH_URL` is gone.
- The Dockerfile, compose file, workspace, root scripts, env examples and docs no longer mention workers.

### Deploying PR 1

1. **Doppler, `api` config (`prd` and `dev`): done on 2026-12-25.**
   - `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` were copied from the workers config. They match the PWA's `VITE_VAPID_PUBLIC_KEY`.
   - `WORKERS_HEALTH_URL` and `REDIS_URL` were removed.
   - Every other value the api and workers configs share was already identical, apart from `PORT` and `OTEL_SERVICE_NAME`. Both use a direct (non-pooler) `DATABASE_URL`.
2. **Dokploy:**
   - Remove `DOPPLER_TOKEN_WORKERS`, `OTEL_SERVICE_NAME_WORKERS` and `WORKERS_HEALTH_URL`.
   - Stop and remove the old workers container. `docker compose up` does not remove a deleted service. The old container runs the recurring tick without the lock, so it could post recurring expenses twice next to the new API.
3. **After the deploy works:** delete the workers Doppler config and revoke its token.

## PR 2: one origin, with the old API host still working

### Constraints this design works around

These come from how `@better-auth/mcp` and `@better-auth/oauth-provider` 1.7.28 behave:

- **Tokens name an issuer and an audience.** Access tokens are JWTs. Today `iss` is `https://api.tabit.in/api/auth` (Better Auth's `baseURL` plus `/api/auth`) and `aud` is `https://api.tabit.in/mcp` (`getMcpResource()`). The REST API uses the same tokens and the same audience (`apps/api/src/v1/auth.ts`).
- **`requireMcpAuth` accepts one issuer and one audience.** It checks the issuer against `baseURL` and the audience against the resource it's given.
- **MCP clients pin the URL.** They save the URL they connected to, and they check that the protected-resource metadata's `resource` field equals it (RFC 9728). That rules out redirecting `/mcp` to `/api/mcp`, and many clients don't follow redirects on POST anyway.
- **Clients refresh at the saved token URL.** They refresh about every hour (`accessTokenExpiresIn` is 3600) at the token endpoint they discovered, `https://api.tabit.in/api/auth/oauth2/token`. Refresh tokens last 30 days and rotate.
- **A refreshed token keeps its audience.** The refresh grant copies the audience from the stored refresh token (`resources ?? refreshToken.resources`). It checks that the resource exists in `oauthResource` and that the client is linked to it in `oauthClientResource`. Only `iss` changes, to whatever `baseURL` is now.
- **Configured resources are inserted once.** The `insertOnly` seeding never deletes rows, so the `https://api.tabit.in/mcp` row stays in `oauthResource` after the config changes.
- **The issuer has one `baseURL`.** Better Auth can resolve `baseURL` per host, but `mcp({ resource })` is static. Running two issuers at once isn't worth the complexity.

### Design

**Hostnames.** `app.tabit.in` and `api.tabit.in` both route to the one container. Cloudflare and Dokploy domains stay as they are, and `api.tabit.in` is added to the merged service.

**The issuer moves.** Better Auth's `baseURL` becomes `https://app.tabit.in`, so the issuer becomes `https://app.tabit.in/api/auth`.
- The MCP resource becomes `https://app.tabit.in/api/mcp`.
- The old resource `https://api.tabit.in/mcp` goes in the provider's `resources` and `clientRegistrationDefaultResources`. Clients that register during the month can then still get tokens for it.

**Token checks.** A new helper in `apps/api/src/lib/access-token.ts` replaces `requireMcpAuth` in both `mcp.ts` and `v1/auth.ts`. It is built on `createMcpProtectedRequestHandler`, which takes an explicit issuer and audience, and it has two modes:

| Mode | Accepts `iss` | Accepts `aud` | Used by |
| --- | --- | --- | --- |
| New | `https://app.tabit.in/api/auth` | `https://app.tabit.in/api/mcp` | `/api/mcp`; `/api/v1` on app.tabit.in |
| Legacy | `https://api.tabit.in/api/auth` or `https://app.tabit.in/api/auth` | `https://api.tabit.in/mcp` | `/mcp`; `/api/v1` on api.tabit.in |

- The mode is picked from the path for MCP and from the `Host` header for `/api/v1`.
- An unverified peek at `aud` can also choose the mode. Whichever way it's chosen, the signature, issuer and expiry are always verified.
- Keys come from the same JWKS table, so old tokens still verify.
- The consent, ban, disabled-client and rate-limit checks stay as they are.

**Discovery documents:**

| URL | Returns |
| --- | --- |
| `app.tabit.in/.well-known/oauth-protected-resource/api/mcp` | Served by the plugin: resource `https://app.tabit.in/api/mcp`, authorization server `https://app.tabit.in/api/auth` |
| `api.tabit.in/.well-known/oauth-protected-resource/mcp` | Served by our own handler: resource `https://api.tabit.in/mcp`, authorization server `https://app.tabit.in/api/auth`, same scopes |
| `/.well-known/oauth-authorization-server/api/auth` and `/.well-known/openid-configuration/api/auth` | Served by Better Auth on both hosts, both naming the new issuer |

Clients follow the protected-resource document to `app.tabit.in`, so the issuer always matches.

**The `WWW-Authenticate` challenge** on each endpoint points at that endpoint's own metadata. `/mcp` points at `https://api.tabit.in/.well-known/oauth-protected-resource/mcp`, and `/api/mcp` and `/api/v1` point at the new one.

**Sign-in.** A GET to `api.tabit.in/api/auth/oauth2/authorize` returns a 302 to the same path and query on `app.tabit.in`. Sign-in and consent then happen on the app's own origin. This only matters for clients using cached old metadata, because the rest get the new authorization endpoint from discovery.

**On `api.tabit.in`, these keep working for the month:**
- The token, register, revoke, introspect and userinfo endpoints, and JWKS, with the same open CORS as today. These calls come from servers and send no session cookie.
- `/rpc/*` and `/export/*`, as aliases of the new paths, for PWAs still running an old build.
- `/api/v1/*`, with the legacy token mode.

**Paths on app.tabit.in:**
- `/api/rpc/*` is the oRPC handler, so `RPCHandler` gets the `/api/rpc` prefix. `/rpc/*` stays as an alias on both hosts until the cutoff. Installed PWAs on an old build call `/rpc` on `api.tabit.in`, and their next update switches them over.
- `/api/export` and `/api/export/tabs/:tabId` are the export downloads. `/export/*` stays as an alias.
- `/api/mcp` is the new MCP endpoint. `/mcp` is legacy, and the router accepts it only on `api.tabit.in`.

### Serving the PWA and admin from Hono

Files:
- **`apps/api/src/static.ts`** mounts both SPAs after every `/api`, `/.well-known`, `/health`, `/mcp`, `/rpc` and `/export` route.
- **The PWA's `dist`** stays at `apps/pwa/dist` in the image (`PWA_DIST_DIR` overrides it).
- **The admin's `dist`** stays at `apps/admin/dist` (`ADMIN_DIST_DIR`), built with Vite `base: "/admin/"` and a TanStack Router `basepath` of `/admin`.

Rules ported from `apps/pwa/nginx.conf` and `apps/admin/nginx.conf`:

| Request | Response |
| --- | --- |
| `sw.js`, `index.html`, `manifest.webmanifest` | `Cache-Control: no-cache, no-store, must-revalidate`. The manifest gets `Content-Type: application/manifest+json`. |
| `/assets/*` and `/admin/assets/*` that exist | `public, max-age=31536000, immutable` |
| `/assets/*` that's missing | Try the retired-assets folder next, then return 404 with `Cache-Control: no-store`. Never fall back to `index.html`, because that causes "HTML as JS" MIME errors and Cloudflare would cache the bad response. |
| Other public files (icons, splash screens, fonts, `.txt`) | `public, max-age=86400` |
| Any other GET or HEAD with `Accept: text/html` | `index.html` of the matching SPA. `/admin/*` gets the admin's, everything else gets the PWA's. |
| Everything else | 404 |

Every static response gets `X-Robots-Tag: noindex, nofollow`, `X-Content-Type-Options: nosniff`, and `X-Frame-Options: SAMEORIGIN` and `Referrer-Policy: strict-origin-when-cross-origin` on HTML.

Compression is done by Cloudflare. As a fallback, Hono's `compress()` applies to text responses, but not to SSE (`/api/rpc` streaming) or to downloads that are already compressed (`/api/export`).

**Retired assets.** `apps/pwa/docker/retain-assets.sh` becomes `retainAssets()` at API startup, on when `RETAINED_ASSETS_DIR` is set. It copies the current `apps/pwa/dist/assets` into `/var/cache/tab-assets/assets` and deletes files older than `RETAIN_ASSETS_DAYS` (14 days). The `pwa-assets` volume moves to the API service. The admin doesn't need this.

**Service worker.** The `NavigationRoute` denylist in `apps/pwa/src/sw.ts` already covers `/api/` and `/rpc`. Add `/admin`, `/.well-known/`, `/health`, `/mcp` and `/export`, so the PWA's service worker never serves the PWA shell for them. Check that precaching doesn't pick up admin files. They're built separately, so it shouldn't.

### Client changes

**PWA:**
- `lib/orpc-client.ts` uses the relative `/api/rpc`.
- `lib/auth-client.ts` uses the same origin.
- `VITE_API_URL` is removed from code, the compose file, Doppler and docs.
- The connected-apps screen (`app/(app)/me/connected-apps-section.tsx`) shows `https://app.tabit.in/api/mcp`.
- The export links use `/api/export/...`.

**Admin:**
- Base path `/admin`.
- oRPC at the relative `/api/rpc`, and the auth client on the same origin.
- `VITE_API_URL` and `VITE_ADMIN_URL` are removed.
- `admin.tabit.in` points at the API too and serves only the admin (`/` redirects to `/admin/`) until the cutoff. On `app.tabit.in`, a service worker from an older PWA build answers `/admin` with the PWA until that browser applies the PWA update, so the old address is the safe one for a while. At the cutoff it becomes a 301 to `app.tabit.in/admin`.
- On `api.tabit.in`, page loads redirect to `app.tabit.in`, so the old host never becomes a second copy of the app.

**Dev:**
- The Vite dev proxies for the PWA and admin forward `/api`, `/.well-known`, `/mcp`, `/rpc` and `/export` to the API on 3001.
- The admin dev server keeps its own port and serves under `/admin`.
- Update the run-local skill.

### Server config changes

**Env:**
- `VITE_API_URL` on the API becomes `PUBLIC_URL=https://app.tabit.in`, which `getApiBaseUrl()` reads. The old name stays as a fallback.
- Add `LEGACY_API_URL=https://api.tabit.in`. Leaving it empty turns all legacy behavior off.

**CORS:**
- The app's CORS allowlist keeps only what's still cross-origin: localhost dev ports and nothing else in production.
- The open CORS for discovery, the token endpoints and MCP stays.

**Cookies:** keep `BETTER_AUTH_COOKIE_DOMAIN=.tabit.in` until the cutoff. Existing sessions use a `.tabit.in` cookie, and adding a host-only cookie with the same name now would leave browsers sending two. A one-time move to host-only cookies happens at the cutoff, and users log in once more then.

**Better Auth `trustedOrigins`:** `https://app.tabit.in`, plus the dev origins. `admin.tabit.in` stays until the cutoff.

**Website docs and the OpenAPI spec** (`apps/web/src/content/docs/*`, `pages/mcp.mdx`, `llms.txt`, `apps/api/src/v1/snapshot.ts`) switch to `https://app.tabit.in/api/v1` and `https://app.tabit.in/api/mcp`. The MCP page says the old URL works until the cutoff date.

**Admin's system and connected-apps views:** no changes needed.

### Docker and compose

- **Dockerfile:** one `api` target. The pwa and admin build stages stay, with their own Doppler build secrets (`doppler_token_pwa`, `doppler_token_admin`), and the `api` image copies both `dist` folders in. The nginx targets are gone.
- **Compose:** the `api` service keeps its name (so Dokploy's `api.tabit.in` domain keeps pointing at it) and gains the PWA and admin build args, the `pwa-assets` volume, `PUBLIC_URL`, `LEGACY_API_URL` and `RETAINED_ASSETS_DIR`. The `pwa` and `admin` services are deleted.
- **Dokploy:** point the domains `app.tabit.in` and `api.tabit.in` and `admin.tabit.in` at the `api` service on port 3001. Remove the old `pwa` and `admin` containers, because compose won't remove them.
- **Doppler:** the `pwa` and `admin` configs become build secrets of the one image. One option is to merge them into a single `app` config. The simplest is to keep the three configs and pass all three tokens as build secrets.

### Tests

**Unit and integration tests in the API:**
- The access-token helper:
  - A new-mode token passes on `/api/mcp`.
  - A legacy token passes on `/mcp` and on `api.tabit.in/api/v1`.
  - A legacy token is refused on `/api/mcp`.
  - A wrong issuer, expired token or bad signature is refused.
- The legacy protected-resource document has the right `resource` and `authorization_servers`.
- The authorize redirect keeps the path and query.
- Static serving:
  - The cache headers above.
  - A missing chunk gets a 404 that isn't cached.
  - The SPA fallback works for `/tabs/x` and `/admin/users`.
  - No fallback for `/api/nope`, `/.well-known/nope` or `/assets/nope.js`.

**End to end on the local stack, using the shared dev database:**
1. Connect an MCP client (the MCP Inspector or `claude mcp add`) to the old-style URL with `LEGACY_API_URL` pointed at a second local hostname. Call a tool.
2. Switch the config to the new issuer, restart, refresh the token through the old token URL, and call a tool again on `/mcp`.
3. Connect a new client to `/api/mcp`. Sign-in and consent should happen on the app origin.
4. Run the same token through REST v1 on both hosts.
5. In the PWA: log in, check live updates over SSE, export, push subscription, and an offline reload. Deploy a second build and check that an old tab still loads lazy chunks.
6. In the admin under `/admin`: log in, check the pages and impersonation.

Then run `pnpm check`, `pnpm lint`, `pnpm test` (one package at a time), `pnpm build` and `pnpm build:web`.

### Deploying PR 2

1. Add `PUBLIC_URL=https://app.tabit.in` and `LEGACY_API_URL=https://api.tabit.in` to Doppler `api/prd`. The old code ignores both.
2. Deploy. The `api` service (domain `api.tabit.in`) now also serves the app. Compose leaves the old `pwa` and `admin` containers running, so `app.tabit.in` keeps working meanwhile.
3. In Dokploy, move the `app.tabit.in` domain from the `pwa` service to the `api` service, port 3001, path `/`, and `admin.tabit.in` from the `admin` service to `api` the same way.
4. Stop and remove the old `pwa` and `admin` containers.
5. Check the startup log has `Retained PWA assets` and no `Could not retain PWA assets`.
6. Watch the logs for legacy hits (see below) and OAuth errors (`invalid_target`, `invalid_grant`) for a day.

### Known risks

- **Strict cached clients.** A client that cached the old authorization-server metadata and later signs in again without re-checking discovery gets an `iss` that doesn't match. A client that checks RFC 9207 strictly fails once, then reconnects normally. This should be rare.
- **Old service workers.** An installed PWA on an old build keeps calling `api.tabit.in/rpc` until it updates. The aliases cover that for the month.

## Cutoff PR: one month after PR 2 deploys

Set the date when PR 2 deploys (deploy date + 30 days) and put it in the MCP docs page.

**Before the date:**
- Logging: every legacy hit (`/mcp`, `api.tabit.in/api/v1`, `/rpc`, `/export`) logs `legacy_api_host` with the user and client IDs.
- Ten days before, email or notify the users who still have legacy hits or refresh tokens whose resources include `https://api.tabit.in/mcp`. Tell them to reconnect at `https://app.tabit.in/api/mcp`.

**On the date:**
- Remove the legacy token mode, the legacy discovery document, the authorize redirect, the `/mcp`, `/rpc` and `/export` aliases, and `LEGACY_API_URL`.
- Disable the old resource (`oauthResource.disabled = true`) so no new tokens are issued for it.
- Point `api.tabit.in` at a small response: 410 with a JSON body naming the new URL. Remove the hostname later.
- Move to host-only session cookies: unset `BETTER_AUTH_COOKIE_DOMAIN`. Users log in once more.
- Turn `admin.tabit.in` into a 301 to `app.tabit.in/admin`, drop it from `trustedOrigins`, and drop the redirect after a while.
