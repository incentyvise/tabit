# SOUL.md

This file provides guidance when working with code in this repository.

## What This Is

Tab is a Splitwise-alternative for splitting expenses. It's a pnpm + Turborepo monorepo requiring Node >=24.

## Commands

### Development

```bash
pnpm install                          # Install all dependencies
pnpm run build --filter=models --filter=db --filter=otel  # Build shared packages first (required before dev)
pnpm dev                              # Run all apps concurrently (pwa, api; web excluded)
pnpm dev:pwa                          # Run only the PWA
pnpm dev:web                          # Run only the website
```

### Database

```bash
cd packages/db && pnpm db:push        # Push schema (dev; uses Doppler for env)
cd packages/db && pnpm db:generate    # Generate migration files (never hand-edit journal)
cd packages/db && pnpm db:migrate     # Run migrations
cd packages/db && pnpm db:studio      # Open Drizzle Studio
```

### Type checking & linting

```bash
pnpm check                            # TypeScript check across all packages
pnpm lint                             # ESLint across all packages
# Per-package: cd apps/pwa && pnpm check
```

### Testing

```bash
pnpm test                             # Run all tests (Vitest, via Turbo)
pnpm test:watch                       # Watch mode
pnpm --filter services test           # Run only services package tests
```

### Production

```bash
pnpm start:prod                       # Runs db:migrate:prod then starts all services
```

## Architecture

### Monorepo Structure

- `apps/web` — Astro static website (port 3000), hosted on Cloudflare Workers; built by `pnpm build:web`, not `pnpm build`. See `apps/web/README.md`
- `apps/pwa` — Vite + React SPA (port 3003), TanStack Router/Query/Form, oRPC client, realtime over the oRPC `realtime.subscribe` SSE stream from the api
- `apps/api` — Hono API (port 3001): Better Auth at `/api/auth/*`, oRPC at `/api/rpc/*`, MCP at `/api/mcp`, REST at `/api/v1`, `GET /health`; serves the PWA at `/` and the admin at `/admin` (`src/static.ts`)
- `packages/db` — Drizzle ORM schema, client, migrations (PostgreSQL)
- `packages/models` — Shared Zod schemas and TypeScript types
- `packages/rpc` — oRPC `appRouter` (procedures call `services`)
- `packages/queue` — BullMQ `notifications` queue + worker factory
- `packages/auth` — Better Auth (email OTP, 1-year sessions, emails via Sequenzy)
- `packages/shared` — Shared utilities (e.g. `createId`)
- `packages/otel` — OpenTelemetry setup (logs + traces to OTLP/SigNoz)
- `packages/services` — Business logic; used by `rpc` procedures and the api's background jobs
- `packages/data` — Data access layer (used by `services` only; not imported in PWA)

### Key Architectural Patterns

**Same origin**: the API serves the PWA, so the client calls `/api/rpc` and `/api/auth` on its own origin (production: `https://app.tabit.in`), including the realtime stream. In dev, Vite proxies `/api`, `/.well-known`, `/mcp`, `/rpc` and `/export` to `api:3001`. `/rpc`, `/mcp`, `/export` and `api.tabit.in` are legacy aliases until the cutoff in `docs/single-origin-plan.md`. The oRPC client lives in `apps/pwa/src/lib/orpc-client.ts`; `apps/pwa/lib/api.ts` is a compatibility facade with `{ success, error }` shape.

**Auth**: Better Auth at `/api/auth/*` on the API. Sessions are 1 year. PWA uses `better-auth/react` via `apps/pwa/lib/auth-client.ts` with `credentials: 'include'`.

**API**: No REST `/v1`. All app mutations and reads go through oRPC (`packages/rpc`) mounted at `/api/rpc/*` on `apps/api`.

**Database**: Drizzle ORM with PostgreSQL. Schema in `packages/db` (`schema/auth.ts`, `schema/app.ts`). Query logic in `packages/data`; business rules in `packages/services`.

**PWA data flow**: TanStack Query + IDB persistence (`apps/pwa/src/lib/query-client.ts`). Cache buster from `__APP_VERSION__` on deploy. Route loaders prefetch via `apps/pwa/src/lib/route-loaders.ts`. Zustand for UI state.

**PWA routing**: TanStack Router file-based routes under `apps/pwa/src/routes/`. Page components still live in `apps/pwa/app/` (imported by route files). Navigation shim: `apps/pwa/lib/navigation.ts`.

**Forms**: `@tanstack/react-form` + Zod from `models`; helper `apps/pwa/lib/form-zod.ts`.

**AI feature**: oRPC `ai` procedures (Google Generative AI) for natural-language expense entry.

**Real-time**: after mutations, `notificationService` enqueues BullMQ jobs (Postgres backend). The api's background consumer (`apps/api/src/background`) publishes a realtime event with `pg_notify` **and** sends web push; the api relays realtime events to the PWA over the oRPC `realtime.subscribe` stream. PWA: `apps/pwa/src/lib/realtime-manager.ts` + `use-notifications.ts`. On connect, heal gaps via `notifications.listMissed`. For **`expense_added`**, payload `fromUserId` / `fromUserName` are the **payer** (`paidById`).

**Payment reminders**: Direct tab **Remind** calls oRPC `friends.sendPaymentReminder`. Push copy from `packages/models/src/notification.ts`.

**Exchange rates (FX)**: Frankfurter via `packages/services/src/fx-rate.ts`. Crons run in the api's background jobs (`apps/api/src/background`; FX daily 16:00 Europe/Berlin, recurring every 15m), each behind a Postgres advisory lock.

**Placeholder friends**: Merge via oRPC `tabs` procedures. PWA members UI at `/tabs/:tabId/members`.

**Offline**: IndexedDB queue (`apps/pwa/lib/offline-queue.ts`) for friend/tab invite actions plus expense CRUD and settlements; sync on `online` and service worker `PROCESS_OFFLINE_QUEUE` message. Server wins on conflict (toast).

### Environment Variables

Prefer **Doppler** (`doppler run --`) for dev and Docker (`DOPPLER_TOKEN_*`). Fallback: root `.env` / `.env.local`. See `.env.example`.

**PWA Docker**: `DOPPLER_TOKEN_PWA` / `DOPPLER_TOKEN_ADMIN` are **BuildKit build secrets** (`--secret id=doppler_token,env=…`, never `--build-arg`; Vite bakes `VITE_*` into the static bundle). `TURBO_TOKEN` is a build secret too. The API uses Doppler at **runtime**. Secrets don't change Docker's cache key, so bump `DOPPLER_CONFIG_VERSION` to rebuild the PWA/admin images after changing their Doppler token or values.

- `DATABASE_URL` — PostgreSQL
- `BETTER_AUTH_SECRET`, `BETTER_AUTH_COOKIE_DOMAIN`, `BETTER_AUTH_TRUSTED_ORIGINS`
- `PUBLIC_URL` — the app's public origin (`https://app.tabit.in`): auth `baseURL`, OAuth issuer, MCP resource. `LEGACY_API_URL` — the old API origin (`https://api.tabit.in`), accepted until the cutoff
- `CORS_ORIGIN`, `PWA_URL`, `WEB_URL`
- `VAPID_*` / `VITE_VAPID_PUBLIC_KEY` — Web push
- `VITE_RYBBIT_SCRIPT_URL`, `VITE_RYBBIT_SITE_ID` — Rybbit analytics in the PWA (build time, off unless both are set). Never send raw URLs, ids, expense descriptions, amounts, tab names or other people's details: go through `apps/pwa/lib/analytics.ts`
- `DISCORD_WEBHOOK_URL` — Cron/job failure alerts

**OpenTelemetry**: Tracing is always enabled unless `OTEL_SDK_DISABLED=true`. Set `OTEL_EXPORTER_OTLP_ENDPOINT` (+ `OTEL_EXPORTER_OTLP_HEADERS` for SigNoz) to export traces and logs to a backend; without an endpoint, spans still run locally and `traceId` appears in console logs. `LOG_LEVEL` controls console/OTLP verbosity (`debug` | `info` | `warn` | `error`, default `info`). Slow RPCs log at `warn` when duration ≥ 1s (`SLOW_RPC_MS` in `packages/otel`).

**Logging policy**: Use **spans + span events** for request timing and internal phases. Use **INFO** for business/audit events (e.g. `Expense created`, `Settlement recorded`). Use **DEBUG** for routine operational detail (RPC start/complete, cache hits, notification delivery). Use **WARN/ERROR** for validation failures, slow paths, and errors. Do not duplicate HTTP + RPC completion logs for `/api/rpc/*` happy paths.

Variables: `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_SERVICE_NAME`, `OTEL_SDK_DISABLED`, `LOG_LEVEL`, `OTEL_TRACES_EXPORTER`, `OTEL_LOGS_EXPORTER`.

### HTTPS for PWA (local dev)

The PWA runs over HTTPS by default (needed for service workers). Certs go in `certs/` at repo root. Generate with:

```bash
pnpm generate-https-certs  # requires mkcert
```

## UI Conventions

**Mobile first**: PWA and web are designed mobile-first. Optimize for small screens first, then scale up.

**Display names**: When showing avatar names or user names in the UI (e.g. "Parth Koshti"), always display first name + last initial only (e.g. "Parth K"). Exception: in the friends list, display full names.

## Releases

**User-facing changelog**: Release notes in `apps/pwa/public/changelog.json` are shown to users in the UpdateGate modal. Write for users, not developers. Focus on how changes affect them and what new features are available. Avoid implementation details (e.g. "optimistic updates", "picker trigger")—describe benefits and capabilities instead.
