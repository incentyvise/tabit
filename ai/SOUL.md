# Working on Tab

What a developer or coding agent needs to know before changing this repo. [FEATURES.md](./FEATURES.md) lists what the app does, and the [README](../README.md) covers setup and self-hosting.

Tab splits shared expenses. The repo is a pnpm and Turborepo monorepo on Node 26.

## Where things live

Requests go one way: PWA or admin → `apps/api` → `packages/rpc` → `packages/services` → `packages/data` → `packages/db`. Business rules belong in `services` and queries in `data`. The PWA never imports either one.

| Path | Role |
| --- | --- |
| `apps/api` | Hono server on 3001. Serves oRPC (`/api/rpc`), Better Auth (`/api/auth`), MCP (`/api/mcp`), REST (`/api/v1`) and `/health`, plus the built PWA and admin (`src/static.ts`). Background jobs run in the same process (`src/background`) |
| `apps/pwa` | The app: a React SPA on 3003 |
| `apps/admin` | The admin console on 3004, served under `/admin` |
| `apps/web` | The tabit.in website: static Astro on Cloudflare Workers. `pnpm build` skips it, so use `pnpm build:web`. See `apps/web/README.md` |
| `packages/auth` | Better Auth: emailed codes, one-year sessions, OAuth for MCP. `src/email.ts` sends the codes |
| `packages/db` | Drizzle schema (`schema/auth.ts`, `schema/app.ts`), client and migrations |
| `packages/design` | Colours, fonts, buttons, faces and the logo, shared by all three frontends |
| `packages/mcp` | MCP tools |
| `packages/models` | Zod schemas and the types made from them |
| `packages/otel` | Logs and traces |
| `packages/queue` | BullMQ queues on Postgres, rate limits and realtime `LISTEN`/`NOTIFY` |
| `packages/shared` | Helpers used on both server and client, such as ids, currencies and debt simplification. `src/env.ts` works out the server's addresses |

## Everyday commands

From the repo root:

- `pnpm build:packages`, once after installing, then `pnpm dev` for the API and PWA. `pnpm dev:admin` and `pnpm dev:web` start the other two.
- `pnpm check`, `pnpm lint` and `pnpm test`. Add a filter to test one package: `pnpm --filter services test`.
- After a schema change, `pnpm db:generate` writes the migration and `pnpm db:migrate` applies it. Never edit the migration journal by hand.

## Settings

`.env.example` lists every variable. `scripts/with-env.mjs` starts the dev and database commands with the root `.env` if there is one, and otherwise through Doppler.

- `PUBLIC_URL` is the app's address. Links, trusted origins, the OAuth issuer and the MCP resource come from it, so read it through `getPublicUrl()` or `getAppUrl()`, never `process.env`.
- Compose passes unset variables as empty strings. Use `envValue()`, which treats those as unset.
- Never fall back to a `tabit.in` address: other people host Tab too.
- In production, `apps/api/src/check-env.ts` refuses to start without the required settings.
- `VITE_*` values are baked into the PWA and admin when they're built. In Docker, Doppler and Turborepo tokens are BuildKit secrets, never build args. Secrets don't change Docker's cache key, so raise `DOPPLER_CONFIG_VERSION` after changing one.
- `LEGACY_API_URL` keeps the hosted instance's old API address working until the cutoff in `docs/single-origin-plan.md`.

Local development runs on `http://localhost`, which browsers treat as secure, so service workers and push work there.

## PWA

- **One origin.** The app calls its own origin, and Vite forwards API paths to port 3001 in development.
- **Data.** Reads and writes go through the oRPC client (`src/lib/orpc-client.ts`). `lib/api.ts` wraps it in `{ success, error }` results. TanStack Query keeps its cache in IndexedDB (`src/lib/query-client.ts`), and route loaders prefetch (`src/lib/route-loaders.ts`). Zustand holds UI state.
- **Routes.** TanStack Router files are in `src/routes`, and most page components are in `app`. `@` points to `apps/pwa`.
- **Forms.** TanStack Form with Zod schemas from `models`, using `lib/form-zod.ts`.
- **Offline.** `lib/offline-queue.ts` holds friend and tab invite actions, and the service worker or the `online` event sends them. The server wins a conflict.
- **Time zone.** Take it from the browser with `detectLocale()`. Don't look up IP addresses.
- **IP addresses.** Never store, log or trace them. They are only read in memory to limit sign-in attempts.
- **Analytics.** Only through `lib/analytics.ts`. Never send raw URLs, ids, expense descriptions, amounts, tab names or other people's details.

## Server features

- **Notifications.** A change queues a job with `notificationService`. The consumer sends the realtime event through `pg_notify` and the web push. The app reads events from `realtime.subscribe` and catches up with `notifications.listMissed` when it reconnects. In `expense_added`, `fromUserId` and `fromUserName` are the person who paid.
- **Payment reminders.** `friends.sendPaymentReminder`, with wording from `packages/models/src/notification.ts`.
- **AI entry.** The oRPC `ai` procedures call a model through OpenRouter.
- **Exchange rates.** Frankfurter, in `packages/services/src/fx-rate.ts`.
- **Scheduled jobs.** Each one takes a Postgres advisory lock, so an overlapping deploy can't run it twice.

## Logging

- Use spans and span events for timing, `info` for things that happened in the business (an expense was created), `debug` for routine detail, and `warn` or `error` for failures and slow requests. A call slower than `SLOW_RPC_MS` logs a warning.
- RPC calls already log themselves, so don't log them again in HTTP middleware.
- Never log a sign-in code through `otel`, which can send logs to another service.
- Traces are exported only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set. `OTEL_SDK_DISABLED=true` turns tracing off.

## Interface

- Design for a phone first.
- Show people as first name and last initial ("Alex Morgan" becomes "Alex M"). The friends list shows full names.
