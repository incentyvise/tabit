<img src="apps/pwa/public/icon-512x512.png" alt="Tab logo" width="96" height="96">

# Tab: free, open source Splitwise alternative

**Tab is a free, open source app for splitting expenses with friends, roommates, partners and travel groups.** It tracks who paid, who owes whom and the fewest payments needed to settle up. There are no ads, no daily expense limit and no paid tier. Use the free hosted version at [tabit.in](https://tabit.in), or self-host it with Docker.

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Hosted: tabit.in](https://img.shields.io/badge/hosted-tabit.in-2ea44f.svg)](https://tabit.in)
[![MCP server](https://img.shields.io/badge/MCP-app.tabit.in%2Fapi%2Fmcp-8a2be2.svg)](https://tabit.in/mcp)

[Open the app](https://app.tabit.in) · [Website](https://tabit.in) · [Compare alternatives](https://tabit.in/splitwise-alternative) · [Guides](https://tabit.in/guides) · [Self-host](#self-hosting-with-docker-compose) · [Support the project](https://tabit.in/support)

<p>
  <img src="apps/web/src/assets/app/add-expense.png" alt="Adding an expense in Tab, split between five people" width="32%">
  <img src="apps/web/src/assets/app/tab.png" alt="A group in Tab with your balance and recent expenses" width="32%">
  <img src="apps/web/src/assets/app/settle-up.png" alt="Recording a payment to settle up in Tab" width="32%">
</p>

## Sponsors

Tab is free to use thanks to its sponsors:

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

Want to sponsor Tab? See [tabit.in/support](https://tabit.in/support).

## Contents

- [What is Tab?](#what-is-tab)
- [Features](#features)
- [Tab vs Splitwise and other apps](#tab-vs-splitwise-and-other-apps)
- [Use Tab from AI apps (MCP)](#use-tab-from-ai-apps-mcp)
- [Self-hosting with Docker Compose](#self-hosting-with-docker-compose)
- [Local development](#local-development)
- [Architecture and tech stack](#architecture-and-tech-stack)
- [FAQ](#faq)
- [Contributing](#contributing) · [License](#license)

## What is Tab?

Tab is a shared expense tracker, like Splitwise or Tricount, released as open source under the AGPL-3.0 license. You add an expense, choose who paid and how to split it, and Tab keeps a running balance between everyone. It works for one-on-one tabs and groups, in any currency, and installs as an app on iPhone, Android and desktop from the browser. See [how Tab works](https://tabit.in/guides/how-tab-works), step by step.

Why it exists: commercial splitting apps can change the rules at any time. Free tiers get daily caps, features move behind subscriptions, and years of expense history become leverage. Tab is built so that can't happen:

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
- [MCP server](#use-tab-from-ai-apps-mcp) so Claude, ChatGPT, Cursor and other AI apps can read and manage your tabs

### App and privacy

- Progressive web app: install on iPhone, Android, macOS, Windows and Linux from the browser
- Real-time sync over server-sent events and web push notifications
- Cached data on the device, so you can read your tabs offline (adding needs a connection)
- Passwordless sign-in with a one-time email code
- Self-hostable, with an admin console for your instance
- Export all your data at any time (profile → **Download my data**): a ZIP with a complete JSON file and a Splitwise-format CSV per tab, which imports back into Tab or any app that reads Splitwise files. One tab can be exported as CSV from its Manage page. See the [export guide](https://tabit.in/guides/export-your-data)

**Not yet:** receipt scanning, native app store apps, sending money inside the app.

## Tab vs Splitwise and other apps

| | Tab | Splitwise free | Splitwise Pro | Tricount | Spliit |
| --- | --- | --- | --- | --- | --- |
| Price | Free | Free | About $40/year (US) | Free | Free |
| Unlimited expenses | Yes | 4 a day | Yes | Yes | Yes |
| No ads | Yes | No | Yes | Yes | Yes |
| Automatic currency conversion | Yes | No | Yes | Yes | |
| Search expenses | Yes | No | Yes | | Yes |
| Spending charts | Yes | No | Yes | | |
| Recurring expenses | Yes | Yes | Yes | Added by hand | Beta |
| Imports Splitwise | Yes | | | Yes | No |
| Receipt scanning | No | US and UK | Yes | | Beta |
| App store apps | Installs from browser | Yes | Yes | Yes | iPhone |
| Open source | Yes (AGPL-3.0) | No | No | No | Yes (MIT) |
| Self-hostable | Yes | No | No | No | Yes |

Blank cells: the app's own pages don't say. Checked against each app's help pages and store listings in December 2026; sources and the full list (Venmo Groups, Splid, Settle Up, SplitPro, IHateMoney, Cospend) are on the website:

- [Splitwise alternatives compared](https://tabit.in/splitwise-alternative)
- [Open source Splitwise alternatives you can self-host](https://tabit.in/open-source-splitwise-alternative)
- [Splitwise's free limit explained](https://tabit.in/guides/splitwise-free-limit) · [What Splitwise Pro costs](https://tabit.in/guides/splitwise-pro-cost)
- [Tricount vs Splitwise](https://tabit.in/compare/tricount-vs-splitwise) · [Venmo Groups vs Splitwise](https://tabit.in/compare/venmo-groups-vs-splitwise)

## Use Tab from AI apps (MCP)

Tab ships a remote [Model Context Protocol](https://modelcontextprotocol.io) server at `<your Tab URL>/api/mcp` (hosted: `https://app.tabit.in/api/mcp`). Add it as a custom connector and sign in with your Tab account when asked:

- **Claude (claude.ai / Desktop):** Settings → Connectors → Add custom connector → paste the URL.
- **Claude Code:** `claude mcp add --transport http tab https://app.tabit.in/api/mcp`, then run `/mcp` to sign in.
- **ChatGPT, Cursor, VS Code and others:** add a remote MCP server with the same URL.

Then ask in plain language: "add 60 for dinner in Lisbon trip, split with Sam and Priya", "how much did we spend on groceries in March?", "who should pay whom to settle the flat?".

You approve each app on a consent screen. Read access covers tabs, friends, balances, expenses and settlements. Write access adds and edits expenses (up to 50 at once) and settlements, manages tabs and recurring expenses, and can send friend requests, pokes and payment reminders. Likely duplicates are flagged before they're added. Anything an app adds shows as **"via MCP · <app>"** in history, the activity feed and notifications. Disconnect apps any time from **Profile → Connected apps**. More at [tabit.in/mcp](https://tabit.in/mcp).

Under the hood: Better Auth's `@better-auth/mcp` plugin makes the API an OAuth 2.1 authorization server (PKCE, dynamic client registration and Client ID Metadata Documents, audience-bound JWT access tokens, refresh tokens), and `packages/mcp` defines the tools on top of the existing services layer. Self-hosters get it by default; set `MCP_ENABLED=false` to turn it off. Sign-in happens on the PWA, so the API and PWA must share the session cookie (same host, or `BETTER_AUTH_COOKIE_DOMAIN` set to their parent domain).

## Self-hosting with Docker Compose

Tab runs as one container built from [cloud-docker-compose.yml](cloud-docker-compose.yml): the **api** serves the app at `/`, the admin console at `/admin` and the API under `/api`, and runs the background jobs. You bring PostgreSQL; nothing else.

### Requirements

- A Linux server with Docker and Docker Compose (BuildKit, on by default since Docker 23). 2 GB of RAM is comfortable for building the image
- PostgreSQL 14+ (managed, like Neon or Supabase, or your own). Use a direct connection, not a transaction-mode pooler: queues and realtime rely on `LISTEN`/`NOTIFY`
- A domain for the app, for example `app.example.com`
- An SMTP server or email service to send sign-in codes. You can start without one: codes are then printed in the container's log

### 1. Clone and configure

```bash
git clone https://github.com/incentyvise/tabit.git
cd tabit
cp .env.example .env
```

### 2. Set environment variables

Compose reads `.env` for both the build and the running container. Three values are required, and the container stops with a clear message if one is missing:

| Variable | Description |
| --- | --- |
| `PUBLIC_URL` | The address people open, e.g. `https://app.example.com`. Links, sign-in and the MCP address (`/api/mcp`) all come from it |
| `DATABASE_URL` | PostgreSQL connection string |
| `BETTER_AUTH_SECRET` | Random secret, at least 32 characters (`openssl rand -base64 32`) |

Recommended:

| Variable | Description |
| --- | --- |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | Sends sign-in codes by email. The port defaults to 587; `EMAIL_FROM` is required with SMTP. TLS from the start is on for port 465, or set `SMTP_SECURE=true`. Other ports must offer STARTTLS when a user is set, unless `SMTP_REQUIRE_TLS=false` |
| `ADMIN_EMAILS` | Comma-separated emails allowed into the admin console |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VITE_VAPID_PUBLIC_KEY` | Push notifications. Create the keys with `npx web-push generate-vapid-keys` and use the public key for both public values |
| `WEBHOOK_SECRET_ENCRYPTION_KEY` | Encrypts webhook signing secrets. Connected apps can't register webhooks without it. See [docs/webhooks.md](docs/webhooks.md) |

Optional:

| Variable | Description |
| --- | --- |
| `SEQUENZY_API_KEY` | Sends sign-in codes through [Sequenzy](https://sequenzy.com) instead of SMTP |
| `SEQUENZY_SYNC_ENABLED` | `true` also copies people (email, name, counts and milestones) to your Sequenzy audience every hour, for lifecycle emails. Needs `SEQUENZY_API_KEY`. Off by default, and not needed to run Tab |
| `OPENROUTER_API_KEY` | AI expense entry. Limited per person by `AI_RATE_LIMIT_PER_MIN` (default 10) and `AI_RATE_LIMIT_PER_DAY` (default 100) |
| `MCP_ENABLED` | `false` turns off the MCP server and the REST API (on by default). `MCP_RATE_LIMIT_PER_MIN` defaults to 120 |
| `VAPID_SUBJECT` | How push services can contact you, e.g. `mailto:you@example.com`. Defaults to `PUBLIC_URL` |
| `VITE_DONATE_URL` | Adds a Donate link to the app |
| `VITE_RYBBIT_SCRIPT_URL`, `VITE_RYBBIT_SITE_ID` | [Rybbit](https://rybbit.io) analytics in the app (both required) |
| `DISCORD_WEBHOOK_URL` | Posts new sign-ups and failed jobs to Discord. Sign-up messages include the person's email |
| `LOG_LEVEL`, `OTEL_*` | Log detail, and OpenTelemetry export (SigNoz, etc.) |

[.env.example](.env.example) lists the rest, including settings for running parts of Tab on separate addresses.

**Build-time values:** `PUBLIC_URL` and the `VITE_*` values are also baked into the app when the image is built, so rebuild after changing one.

**Doppler is optional.** If you keep secrets in [Doppler](https://doppler.com), set `DOPPLER_TOKEN_API`, `DOPPLER_TOKEN_PWA` and `DOPPLER_TOKEN_ADMIN`, and the container and its build load secrets from it. Docker doesn't rebuild when only Doppler changes: after changing the PWA or admin token, or a value they load, raise `DOPPLER_CONFIG_VERSION` in `.env`.

### 3. Build and start

```bash
docker compose -f cloud-docker-compose.yml up -d --build
```

The api container runs database migrations before it starts listening. The api exposes `/health` for health checks.

### 4. Put a reverse proxy in front

The api listens only on the internal `tabit` network. Route your domain to it with any reverse proxy that handles TLS and streams responses (realtime uses server-sent events). With [Caddy](https://caddyserver.com), save this as `caddy.yml` next to the compose file:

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
  reverse_proxy api:3001
}
```

Then start both together:

```bash
docker compose -f cloud-docker-compose.yml -f caddy.yml up -d --build
```

Caddy gets TLS certificates automatically. The API serves oRPC at `/api/rpc` (including the realtime event stream), Better Auth at `/api/auth`, MCP at `/api/mcp` and the REST API at `/api/v1`. On Nginx, turn off `proxy_buffering` so events aren't held back.

To try it locally without a proxy, add `ports: ["3001:3001"]` to the api service and set `PUBLIC_URL=http://localhost:3001`.

### 5. Sign in

Open your app URL, enter your email and use the code from the email. Without an email provider, find the code in the log:

```bash
docker compose -f cloud-docker-compose.yml logs api | grep "code for"
```

Emails listed in `ADMIN_EMAILS` can also sign in to the admin console at `/admin`.

**What admins can see:** everyone's profile, email, tabs, expenses, payments and signed-in devices. They can also open someone's account. Give access only to people you trust with that, and tell the people who use your instance.

Tab doesn't store or log IP addresses. Your reverse proxy may, so check its access log settings.

What admins change is kept in the `admin_action` table: the admin's email, the email or name of who or what it was about, the reason and any notes. Tab never deletes these entries itself, apart from the text of notes an admin removes. If you have to erase someone's data, erase them there too.

**If you change the code:** Tab is licensed under [AGPL-3.0](LICENSE), so the people who use your version must be able to get its source. Point the source links in `apps/pwa/src/config.ts` and `apps/admin/src/lib/config.ts` to it.

### Updating

```bash
git pull
docker compose -f cloud-docker-compose.yml up -d --build
```

Migrations run automatically when the api starts. The `pwa-assets` volume keeps the previous build's files, so installed apps on an older version keep working while they update.

### Production checklist

- TLS on your domain
- Automated PostgreSQL backups (everything lives there: expense history, queues in the `bullmq` schema and rate limits)
- VAPID keys set, so people get push notifications
- Optional: `OTEL_*` for logs and traces
- The hosted instance runs this same compose file on [Dokploy](https://dokploy.com), which works well if you want a UI for deploys

### Deployment architecture

```mermaid
graph LR
    User[Browser or installed PWA] --> Proxy[Reverse proxy, TLS]
    Proxy --> API[api :3001<br/>app, /admin, /api, background jobs]
    API --> DB[(PostgreSQL)]
```

## Local development

**Prerequisites:** Node.js 26+, pnpm 10 and PostgreSQL.

```bash
pnpm install          # install dependencies
pnpm build:packages   # build shared packages
cp .env.example .env  # set the three required values, with PUBLIC_URL=http://localhost:3003
pnpm db:migrate       # create the tables
pnpm dev              # start the api and pwa
```

The dev and database commands read the root `.env`. Without one, they use the [Doppler CLI](https://docs.doppler.com/docs/install-cli) if it's installed, or whatever your shell has set.

| Service | URL | Command |
| --- | --- | --- |
| PWA | http://localhost:3003 | `pnpm dev` |
| API | http://localhost:3001 | `pnpm dev` |
| Admin console | http://localhost:3004/admin/ | `pnpm dev:admin` |

Without an email provider, sign-in codes are printed in the API's output. Install and push work on `http://localhost`, so you don't need HTTPS certificates.

### Commands

```bash
pnpm dev              # api and pwa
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
| `apps/api` | Hono + oRPC API, Better Auth, the MCP endpoint, plus background jobs: queue consumers (notifications, webhooks), web push and crons (recurring expenses, FX rates). Port 3001 |
| `apps/admin` | Admin console (Vite + React), port 3004 |
| `apps/web` | The tabit.in website |
| `packages/services` | Business logic: validation, authorization, notifications |
| `packages/data` | Data access layer |
| `packages/db` | Drizzle schema and migrations |
| `packages/rpc` | oRPC router and procedures |
| `packages/mcp` | MCP server tools |
| `packages/auth` | Better Auth setup |
| `packages/emails` | Email templates (React Email) |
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
        API[API - Hono + oRPC + MCP, queues, push, cron]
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
    Services --> Data
    Data --> DB
```

Business logic lives in the services layer and database access in the data layer, shared by the API and MCP server. Notifications go through a BullMQ queue (stored in Postgres) to consumers running in the API process, which send web push and publish realtime events with Postgres `NOTIFY`; the API relays those to the PWA as a server-sent event stream (`realtime.subscribe`). The PWA persists its query cache to IndexedDB.

- **Frontend:** React 19, Vite, TanStack Router, TanStack Query (IndexedDB persistence), Zustand, service worker
- **Backend:** Hono, oRPC, Better Auth (email one-time codes, OAuth 2.1 for MCP), Drizzle ORM, PostgreSQL, BullMQ (Postgres backend), Web Push
- **Infrastructure:** Docker Compose (on Dokploy), Turborepo, Vitest, optional Doppler and OpenTelemetry
- **Integrations:** OpenRouter for AI expense entry, SMTP or Sequenzy for email

## FAQ

### Is Tab really free?

Yes. The hosted version at [tabit.in](https://tabit.in) has no paid plan, no ads and no limit on expenses, tabs or friends. It's paid for by optional donations. Self-hosting is free too; you pay only for your own server.

### Is Tab a good Splitwise alternative?

It covers what most people use Splitwise for: group and one-on-one balances, uneven splits, recurring bills, multiple currencies and simplified debts. Features that need Splitwise Pro, such as currency conversion, search and charts, are free in Tab. It doesn't scan receipts and isn't in the app stores (it installs from the browser instead). See the [full comparison](https://tabit.in/splitwise-alternative).

### Can I move my data from Splitwise?

Yes. Export a CSV from Splitwise and import it in Tab. Friends who haven't signed up come in as placeholders, and you can merge them into their accounts once they join. [Step-by-step guide](https://tabit.in/guides/import-from-splitwise).

### Is there a Tab app for iPhone or Android?

Tab is a progressive web app. Open [app.tabit.in](https://app.tabit.in) in Safari or Chrome and choose "Add to Home Screen" or "Install". It then runs full screen with push notifications, like a store app.

### Can I self-host Tab?

Yes. It runs on Docker Compose with PostgreSQL; follow [Self-hosting with Docker Compose](#self-hosting-with-docker-compose). Your instance includes the MCP server and admin console.

### Does Tab work with ChatGPT or Claude?

Yes, through its [MCP server](#use-tab-from-ai-apps-mcp). Connect it once and you can add expenses, total up spending and check who owes whom by asking.

### Are there open source alternatives to Tab?

Yes: Spliit, SplitPro, IHateMoney and Cospend. Tab is the one that imports Splitwise history and has accounts, recurring bills and an MCP server. [Comparison of open source Splitwise alternatives](https://tabit.in/open-source-splitwise-alternative).

## Contributing

Contributions are welcome. Open an [issue](https://github.com/incentyvise/tabit/issues) to report a bug or suggest a feature. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up and what to check. Report security problems [privately](SECURITY.md).

## Shoutouts

Tab and related projects (Snitchfeed, Conncord) are built with and deployed using these tools:

- [SigNoz](https://signoz.io): open source observability, with logs, traces and metrics in one place
- [Dokploy](https://dokploy.com): self-hosted PaaS for deploying apps with Docker Compose

## License

Tab is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You're free to use, self-host, modify and redistribute it. If you run a modified version as a network service, you must make your modified source available to its users under the same license.

Created by [Parth Koshti](https://parthkoshti.com).
