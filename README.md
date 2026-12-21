<img src="apps/pwa/public/icon-512x512.png" alt="Tab It logo" width="96" height="96">

# Tab It: free, open source Splitwise alternative

**Tab It is a free, open source app for splitting expenses with friends, roommates, partners and travel groups.** It tracks who paid, who owes whom and the fewest payments needed to settle up. There are no ads, no daily expense limit and no paid tier. Use the free hosted version at [tabit.in](https://tabit.in), or self-host it with Docker.

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Hosted: tabit.in](https://img.shields.io/badge/hosted-tabit.in-2ea44f.svg)](https://tabit.in)
[![MCP server](https://img.shields.io/badge/MCP-api.tabit.in%2Fmcp-8a2be2.svg)](https://tabit.in/mcp)

[Open the app](https://app.tabit.in) · [Website](https://tabit.in) · [Compare alternatives](https://tabit.in/splitwise-alternative) · [Guides](https://tabit.in/guides) · [Self-host](#self-hosting-with-docker-compose) · [Support the project](https://tabit.in/support)

<p>
  <img src="apps/web/src/assets/app/add-expense.png" alt="Adding an expense in Tab It, split three ways" width="32%">
  <img src="apps/web/src/assets/app/tab.png" alt="A Tab It group tab with balances, a spending chart and recent expenses" width="32%">
  <img src="apps/web/src/assets/app/settle-up.png" alt="Recording a payment to settle up in Tab It" width="32%">
</p>

## Sponsors

Tab It is free to use thanks to its sponsors:

<table>
  <tr>
    <td align="center" width="200">
      <a href="https://snitchfeed.com"><img src="docs/brand/sponsors/snitchfeed.png" alt="SnitchFeed logo" width="56" height="56"><br><b>SnitchFeed</b></a><br>
      <sub>Social listening for Reddit, X, LinkedIn, Bluesky and Hacker News</sub>
    </td>
    <td align="center" width="200">
      <a href="https://unqueue.dev"><img src="docs/brand/sponsors/unqueue.svg" alt="unqueue logo" width="56" height="56"><br><b>unqueue</b></a><br>
      <sub>Real-time monitoring dashboard for BullMQ</sub>
    </td>
  </tr>
</table>

Want to sponsor Tab It? See [tabit.in/support](https://tabit.in/support).

## Contents

- [What is Tab It?](#what-is-tab-it)
- [Features](#features)
- [Tab It vs Splitwise and other apps](#tab-it-vs-splitwise-and-other-apps)
- [Use Tab It from AI apps (MCP)](#use-tab-it-from-ai-apps-mcp)
- [Self-hosting with Docker Compose](#self-hosting-with-docker-compose)
- [Local development](#local-development)
- [Architecture and tech stack](#architecture-and-tech-stack)
- [FAQ](#faq)
- [Contributing](#contributing) · [License](#license)

## What is Tab It?

Tab It is a shared expense tracker, like Splitwise or Tricount, released as open source under the AGPL-3.0 license. You add an expense, choose who paid and how to split it, and Tab It keeps a running balance between everyone. It works for one-on-one tabs and groups, in any currency, and installs as an app on iPhone, Android and desktop from the browser.

Why it exists: commercial splitting apps can change the rules at any time. Free tiers get daily caps, features move behind subscriptions, and years of expense history become leverage. Tab It is built so that can't happen:

- **Free with no limits.** Unlimited expenses, tabs and friends. No ads. The hosted version at [tabit.in](https://tabit.in) is funded by optional [donations](https://tabit.in/support).
- **Your data, your server.** Self-host it and your expenses never leave your infrastructure.
- **No lock-in.** Import your Splitwise history in, and the code is yours to run, fork and audit.
- **Built to last.** If the maintainers ever move on, anyone can keep running it.

## Features

### Splitting and balances

- One-on-one tabs and group tabs, with a running balance of who owes whom
- Split equally, by exact amounts, by percentages or by shares; each expense shows how its split was set
- Simplified debts: the fewest payments needed to settle a group
- Multi-currency: each tab has a home currency, and expenses and payments in other currencies are converted at the rate for their date
- Recurring expenses (every N days, monthly, or chosen weekdays) with pause and resume
- Spending charts per tab, by payer and time range, and search across a tab's expenses
- Full edit history on every expense; deleted expenses can be restored

### People and groups

- **Placeholder friends**: add people to a group before they sign up. They count in splits, balances and recurring expenses, and the tab owner can merge a placeholder into the real account later with all history kept
- Invite by QR code or link
- Payment reminders on one-on-one tabs, with a choice of tone
- Pokes and emoji reactions on expenses
- Sort friends and tabs by name, recency or activity

### Moving from Splitwise

- Import a Splitwise CSV export; friends who haven't joined yet come in as placeholders. See the [import guide](https://tabit.in/guides/import-from-splitwise)

### AI

- Add expenses by typing or speaking ("Alex paid 30 for pizza in Roomies"), including uneven splits, dates and currencies. You check the result before it saves
- [MCP server](#use-tab-it-from-ai-apps-mcp) so Claude, ChatGPT, Cursor and other AI apps can read and manage your tabs

### App and privacy

- Progressive web app: install on iPhone, Android, macOS, Windows and Linux from the browser
- Real-time sync over server-sent events and web push notifications
- Cached data on the device, and changes made offline are sent when the connection returns
- Passwordless sign-in with a one-time email code
- Self-hostable, with an admin console for your instance
- Export all your data at any time (profile → **Download my data**): a ZIP with a complete JSON file and a Splitwise-format CSV per tab, which imports back into Tab It or any app that reads Splitwise files. One tab can be exported as CSV from its Manage page. See the [export guide](https://tabit.in/guides/export-your-data)

**Not yet:** receipt scanning, native app store apps, sending money inside the app.

## Tab It vs Splitwise and other apps

| | Tab It | Splitwise free | Splitwise Pro | Tricount | Spliit |
| --- | --- | --- | --- | --- | --- |
| Price | Free | Free | About $40/year (US) | Free | Free |
| Unlimited expenses | Yes | 4 a day | Yes | Yes | Yes |
| No ads | Yes | No | Yes | Yes | Yes |
| Automatic currency conversion | Yes | No | Yes | Yes | |
| Search expenses | Yes | No | Yes | | Yes |
| Spending charts | Yes | No | Yes | | |
| Recurring expenses | Yes | Yes | Yes | Added by hand | Beta |
| Imports Splitwise | Yes | | | Yes | No |
| Receipt scanning | No | No | Yes | | Beta |
| App store apps | Installs from browser | Yes | Yes | Yes | iPhone |
| Open source | Yes (AGPL-3.0) | No | No | No | Yes (MIT) |
| Self-hostable | Yes | No | No | No | Yes |

Blank cells: the app's own pages don't say. Checked against each app's help pages and store listings in December 2026; sources and the full list (Venmo Groups, Splid, Settle Up, SplitPro, IHateMoney, Cospend) are on the website:

- [Splitwise alternatives compared](https://tabit.in/splitwise-alternative)
- [Open source Splitwise alternatives you can self-host](https://tabit.in/open-source-splitwise-alternative)
- [Splitwise's free limit explained](https://tabit.in/guides/splitwise-free-limit) · [What Splitwise Pro costs](https://tabit.in/guides/splitwise-pro-cost)
- [Tricount vs Splitwise](https://tabit.in/compare/tricount-vs-splitwise) · [Venmo Groups vs Splitwise](https://tabit.in/compare/venmo-groups-vs-splitwise)

## Use Tab It from AI apps (MCP)

Tab It ships a remote [Model Context Protocol](https://modelcontextprotocol.io) server at `<API URL>/mcp` (hosted: `https://api.tabit.in/mcp`). Add it as a custom connector and sign in with your Tab It account when asked:

- **Claude (claude.ai / Desktop):** Settings → Connectors → Add custom connector → paste the URL.
- **Claude Code:** `claude mcp add --transport http tab https://api.tabit.in/mcp`, then run `/mcp` to sign in.
- **ChatGPT, Cursor, VS Code and others:** add a remote MCP server with the same URL.

Then ask in plain language: "add 60 for dinner in Lisbon trip, split with Sam and Priya", "how much did we spend on groceries in March?", "who should pay whom to settle the flat?".

You approve each app on a consent screen. Read access covers tabs, friends, balances, expenses and settlements. Write access adds and edits expenses (up to 50 at once) and settlements, manages tabs and recurring expenses, and can send friend requests, pokes and payment reminders. Likely duplicates are flagged before they're added. Anything an app adds shows as **"via MCP · <app>"** in history, the activity feed and notifications. Disconnect apps any time from **Profile → Connected apps**. More at [tabit.in/mcp](https://tabit.in/mcp).

Under the hood: Better Auth's `@better-auth/mcp` plugin makes the API an OAuth 2.1 authorization server (PKCE, dynamic client registration and Client ID Metadata Documents, audience-bound JWT access tokens, refresh tokens), and `packages/mcp` defines the tools on top of the existing services layer. Self-hosters get it by default; set `MCP_ENABLED=false` to turn it off. Sign-in happens on the PWA, so the API and PWA must share the session cookie (same host, or `BETTER_AUTH_COOKIE_DOMAIN` set to their parent domain).

## Self-hosting with Docker Compose

Tab It runs as four containers built from [cloud-docker-compose.yml](cloud-docker-compose.yml): **api**, **workers**, **pwa** and **admin**. You bring PostgreSQL; nothing else.

### Requirements

- A Linux server with Docker and Docker Compose (BuildKit, on by default since Docker 23). 2 GB of RAM is comfortable for building the images
- PostgreSQL 14+ (managed, like Neon or Supabase, or your own). Use a direct connection, not a transaction-mode pooler: queues and realtime rely on `LISTEN`/`NOTIFY`
- A domain with subdomains for the app and API (for example `app.` and `api.example.com`), plus `admin.` if you want the admin console
- A [Sequenzy](https://sequenzy.com) API key to email sign-in codes. Without one, codes are printed to the API logs, which is fine for testing

### 1. Clone and configure

```bash
git clone https://github.com/incentyvise/tabit.git
cd tabit
cp .env.example .env
```

### 2. Set environment variables

Edit `.env`. The compose file reads it for both runtime variables and build arguments.

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (direct, not through a transaction-mode pooler) |
| `BETTER_AUTH_SECRET` | Random secret, at least 32 characters (`openssl rand -base64 32`) |
| `BETTER_AUTH_COOKIE_DOMAIN` | Parent domain shared by the app and API, e.g. `.example.com` |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Your PWA URL, e.g. `https://app.example.com` |
| `CORS_ORIGIN` | Your PWA URL (allowed origin for the API) |
| `VITE_API_URL` | Public API URL, e.g. `https://api.example.com` |
| `PWA_URL` | Public PWA URL, also used for invite and push notification links |
| `ADMIN_URL` | Public admin URL |
| `SEQUENZY_API_KEY` | Sends sign-in codes by email |
| `ADMIN_EMAILS` | Comma-separated emails allowed into the admin console |

The compose file defaults several of these to `tabit.in` addresses, so set every one for your domain.

Optional:

| Variable | Description |
| --- | --- |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VITE_VAPID_PUBLIC_KEY` | Web push notifications (`npx web-push generate-vapid-keys`) |
| `OPENROUTER_API_KEY` | AI expense entry. Limited per person by `AI_RATE_LIMIT_PER_MIN` (default 10) and `AI_RATE_LIMIT_PER_DAY` (default 100) |
| `MCP_ENABLED` | `false` turns off the MCP server (on by default). `MCP_RATE_LIMIT_PER_MIN` defaults to 120 |
| `WEBHOOK_SECRET_ENCRYPTION_KEY` | Encrypts webhook signing secrets at rest. Required in production, same value for api and workers. See [docs/webhooks.md](docs/webhooks.md). `CHANGE_LOG_RETENTION_DAYS` (default 90) and `WEBHOOK_DELIVERY_RETENTION_DAYS` (default 14) tune retention and limits |
| `DISCORD_WEBHOOK_URL` | Ops alerts |
| `OTEL_*` | OpenTelemetry export (SigNoz, etc.) |
| `VITE_RYBBIT_SCRIPT_URL`, `VITE_RYBBIT_SITE_ID` | [Rybbit](https://rybbit.io) analytics in the app (both required) |
| `TIMEZONE_IP_LOOKUP` | `0` skips the IP-based timezone suggestion (proxy headers like `CF-Timezone` are still used) |

**Build-time values:** the PWA and admin are static bundles, so their `VITE_*` values are baked in when the image is built. Change them and you need to rebuild. The api and workers read their environment at runtime. Compose fills `VITE_PWA_URL` and `VITE_ADMIN_URL` from `PWA_URL` and `ADMIN_URL`. If your `.env` still uses the old `NEXT_PUBLIC_*` names, compose falls back to them.

**Doppler is optional.** If you keep secrets in [Doppler](https://doppler.com), set `DOPPLER_TOKEN_API`, `DOPPLER_TOKEN_WORKERS`, `DOPPLER_TOKEN_PWA` and `DOPPLER_TOKEN_ADMIN`, and the containers load secrets from it. Otherwise the plain `.env` values are used. The PWA and admin tokens reach the image build as BuildKit secrets, so Docker doesn't rebuild when only Doppler changes: after changing one of those tokens or a value they load, bump `DOPPLER_CONFIG_VERSION` in `.env`.

### 3. Build and start

```bash
docker compose -f cloud-docker-compose.yml up -d --build
```

The api container runs database migrations before it starts listening. The api and workers expose `/health` for health checks.

### 4. Put a reverse proxy in front

The services listen only on the internal `tabit` network. Route your domains to them with any reverse proxy that handles TLS and streams responses (realtime uses server-sent events). With [Caddy](https://caddyserver.com), save this as `caddy.yml` next to the compose file:

```yaml
services:
  caddy:
    image: caddy:2
    restart: always
    ports: ["80:80", "443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy-data:/data
    networks: [tabit]
volumes:
  caddy-data:
```

and this as `Caddyfile`:

```caddyfile
app.example.com {
  reverse_proxy pwa:3003
}
api.example.com {
  reverse_proxy api:3001
}
admin.example.com {
  reverse_proxy admin:3004
}
```

Then start both together:

```bash
docker compose -f cloud-docker-compose.yml -f caddy.yml up -d --build
```

Caddy gets TLS certificates automatically. The API serves oRPC at `/rpc` (including the realtime event stream), Better Auth at `/api/auth` and MCP at `/mcp`. The workers need no public route. On Nginx, turn off `proxy_buffering` for the API so events aren't held back.

To try it locally without a proxy, add `ports: ["3003:3003"]` (and the same for the api) to the services and set the URLs to `http://localhost:<port>`.

### 5. Sign in

Open your app URL, enter your email and use the code from the email (or the API logs). Emails listed in `ADMIN_EMAILS` can also sign in to the admin console.

### Updating

```bash
git pull
docker compose -f cloud-docker-compose.yml up -d --build
```

Migrations run automatically when the api starts. The `pwa-assets` volume keeps the previous build's files, so installed apps on an older version keep working while they update.

### Production checklist

- TLS on every subdomain, and `BETTER_AUTH_COOKIE_DOMAIN` set to the shared parent domain
- Automated PostgreSQL backups (everything lives there: expense history, queues in the `bullmq` schema and rate limits)
- VAPID keys set, so people get push notifications
- Optional: `OTEL_*` for logs and traces
- The hosted instance runs this same compose file on [Dokploy](https://dokploy.com), which works well if you want a UI for deploys

### Deployment architecture

```mermaid
graph LR
    User[Browser or installed PWA] --> Proxy[Reverse proxy, TLS]
    Proxy --> PWA[pwa :3003]
    Proxy --> API[api :3001]
    Proxy --> Admin[admin :3004]
    API --> DB[(PostgreSQL)]
    Workers[workers :3002] --> DB
```

## Local development

**Prerequisites:** Node.js 26+, pnpm 10, PostgreSQL. The dev scripts run through the [Doppler CLI](https://docs.doppler.com/docs/install-cli) (`doppler run`), so either set up Doppler in each app with `doppler setup` or load the same values into your shell.

```bash
pnpm install          # install dependencies
pnpm build:packages   # build shared packages
cp .env.example .env  # then fill in DATABASE_URL, BETTER_AUTH_SECRET, CORS_ORIGIN...
pnpm db:push          # push the schema to your database
pnpm dev              # start api, workers and pwa
```

| Service | URL | Command |
| --- | --- | --- |
| PWA | http://localhost:3003 | `pnpm dev` |
| API | http://localhost:3001 | `pnpm dev` |
| Workers (health only) | http://localhost:3002/health | `pnpm dev` |
| Admin console | http://localhost:3004 | `pnpm dev:admin` |

Without `SEQUENZY_API_KEY`, sign-in codes are printed to the API console. For HTTPS on the local PWA (needed to test install and push on some devices), run `pnpm generate-https-certs` (requires [mkcert](https://github.com/FiloSottile/mkcert)).

### Commands

```bash
pnpm dev              # api, workers and pwa
pnpm dev:admin        # admin console
pnpm check            # TypeScript
pnpm lint             # ESLint
pnpm test             # Vitest
pnpm build            # production build
```

### Project structure

Turborepo monorepo:

| Path | What it is |
| --- | --- |
| `apps/pwa` | The expense app (Vite + React), port 3003 |
| `apps/api` | Hono + oRPC API, Better Auth and the MCP endpoint, port 3001 |
| `apps/workers` | Queue workers (notifications, webhooks), web push, cron jobs (recurring expenses, FX rates), port 3002 |
| `apps/admin` | Admin console (Vite + React), port 3004 |
| `apps/web` | The tabit.in website |
| `packages/services` | Business logic: validation, authorization, notifications |
| `packages/data` | Data access layer |
| `packages/db` | Drizzle schema and migrations |
| `packages/rpc` | oRPC router and procedures |
| `packages/mcp` | MCP server tools |
| `packages/auth` | Better Auth setup |
| `packages/models` | Shared types and Zod schemas |
| `packages/queue` | BullMQ queues on Postgres, rate limits, realtime `LISTEN`/`NOTIFY` |
| `packages/otel` | OpenTelemetry logging and tracing |
| `packages/shared` | Shared utilities |

## Architecture and tech stack

```mermaid
graph TB
    subgraph client [Clients]
        PWA[PWA - Vite + React]
        Admin[Admin - Vite + React]
        AIApps[AI apps via MCP]
    end

    subgraph backend [Backend]
        API[API - Hono + oRPC + MCP]
        Workers[Workers - queues, push, cron]
    end

    subgraph data [Data]
        Services[Services package]
        Data[Data package]
        DB[(PostgreSQL)]
    end

    PWA --> API
    Admin --> API
    AIApps --> API
    API --> Services
    Workers --> Services
    Services --> Data
    Data --> DB
    Workers -. NOTIFY .-> API
```

Business logic lives in the services layer and database access in the data layer, shared by the API, MCP server and workers. Notifications go through a BullMQ queue (stored in Postgres) to the workers, which send web push and publish realtime events with Postgres `NOTIFY`; the API relays those to the PWA as a server-sent event stream (`realtime.subscribe`). The PWA persists its query cache to IndexedDB.

- **Frontend:** React 19, Vite, TanStack Router, TanStack Query (IndexedDB persistence), Zustand, service worker
- **Backend:** Hono, oRPC, Better Auth (email one-time codes, OAuth 2.1 for MCP), Drizzle ORM, PostgreSQL, BullMQ (Postgres backend), Web Push
- **Infrastructure:** Docker Compose (on Dokploy), Turborepo, Vitest, optional Doppler and OpenTelemetry
- **Integrations:** OpenRouter for AI expense entry, Sequenzy for email

## FAQ

### Is Tab It really free?

Yes. The hosted version at [tabit.in](https://tabit.in) has no paid plan, no ads and no limit on expenses, tabs or friends. It's paid for by optional donations. Self-hosting is free too; you pay only for your own server.

### Is Tab It a good Splitwise alternative?

It covers what most people use Splitwise for: group and one-on-one balances, uneven splits, recurring bills, multiple currencies and simplified debts. Features that need Splitwise Pro, such as currency conversion, search and charts, are free in Tab It. It doesn't scan receipts and isn't in the app stores (it installs from the browser instead). See the [full comparison](https://tabit.in/splitwise-alternative).

### Can I move my data from Splitwise?

Yes. Export a CSV from Splitwise and import it in Tab It. Friends who haven't signed up come in as placeholders, and you can merge them into their accounts once they join. [Step-by-step guide](https://tabit.in/guides/import-from-splitwise).

### Is there a Tab It app for iPhone or Android?

Tab It is a progressive web app. Open [app.tabit.in](https://app.tabit.in) in Safari or Chrome and choose "Add to Home Screen" or "Install". It then runs full screen with push notifications, like a store app.

### Can I self-host Tab It?

Yes. It runs on Docker Compose with PostgreSQL; follow [Self-hosting with Docker Compose](#self-hosting-with-docker-compose). Your instance includes the MCP server and admin console.

### Does Tab It work with ChatGPT or Claude?

Yes, through its [MCP server](#use-tab-it-from-ai-apps-mcp). Connect it once and you can add expenses, total up spending and check who owes whom by asking.

### Are there open source alternatives to Tab It?

Yes: Spliit, SplitPro, IHateMoney and Cospend. Tab It is the one that imports Splitwise history and has accounts, recurring bills and an MCP server. [Comparison of open source Splitwise alternatives](https://tabit.in/open-source-splitwise-alternative).

## Contributing

Contributions are welcome. Open an [issue](https://github.com/incentyvise/tabit/issues) to report a bug or suggest a feature. Pull requests should include tests where they make sense, and pass `pnpm check`, `pnpm lint`, `pnpm test` and `pnpm build`.

## Shoutouts

Tab It and related projects (Snitchfeed, Conncord) are built with and deployed using these tools:

- [SigNoz](https://signoz.io): open source observability, with logs, traces and metrics in one place
- [Dokploy](https://dokploy.com): self-hosted PaaS for deploying apps with Docker Compose

## License

Tab It is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You're free to use, self-host, modify and redistribute it. If you run a modified version as a network service, you must make your modified source available to its users under the same license.

Created by [Parth Koshti](https://parthkoshti.com).
