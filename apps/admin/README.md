# Tab Admin

Internal admin console for Tab. Vite + React 19 + TanStack Router/Query SPA on port **3004**
(`app.tabit.in/admin` in prod, served by the API). Talks to the API on the same origin (`/api/rpc/admin.*` and Better Auth `/api/auth/admin/*`).

## Access model

- **Sign-in:** email OTP only (Better Auth `emailOTP`), same flow as the PWA.
- **Admin = role + allowlist.** Better Auth `admin` plugin stores `user.role`; a user is an admin only when
  `role === "admin"` **and** their email is in `ADMIN_EMAILS` (comma-separated, API env).
  - `requireAdmin` (oRPC middleware) promotes allowlisted users to `role=admin` on first admin call and
    rejects everyone else (403), including role=admin users that were removed from the allowlist.
  - A Better Auth `hooks.before` guard rejects `/admin/*` auth endpoints for non-allowlisted callers, so the
    plugin's own ban/impersonate/revoke endpoints can't be reached by a stray role=admin row.
  - Impersonation sessions (`session.impersonatedBy`) never pass `requireAdmin`.
- Non-admins who sign in on the admin app are told so and signed out.

## Rules it keeps

- People's tabs, expenses and payments are **read only** here. To change one, open the person's account and do it in the app.
- Everything an admin changes is written to the **admin log** (`admin_action`): who, what, when and why. This includes
  Better Auth's own admin endpoints. Opening someone's account requires a reason.
- Money is shown in its own currency. A total over several currencies is an estimate in USD from the stored rates.
- Friend tabs are named after the two people in them, or "Friend tab" in lists.

## Pages

| Route | What it answers |
| --- | --- |
| `/login` | Sign in: email, then the 6-digit code |
| `/` Overview | What needs attention, then the main numbers against the period before, charts, newest users, money added |
| `/growth` | Do new people get going and come back: first steps, weekly retention, how expenses are added and split |
| `/users`, `/users/$userId` | Find someone. Their profile, money, devices and apps, activity, notes. Edit profile, open account, sign out, ban, disconnect an app |
| `/tabs`, `/tabs/$tabId` | Find a tab. Balances, who pays whom, members, expenses, payments, history, notes |
| `/expenses`, `/expenses/$expenseId` | Every expense, by date, currency, split, amount and origin. Shares and full history of one |
| `/payments` | What people recorded when they settled up |
| `/recurring` | Repeating expenses, overdue ones, exchange rates |
| `/invites` | Friend requests, tab invites and links, and how many are accepted |
| `/queue` Jobs | Background jobs by queue and state. Retry, run now, remove, pause |
| `/notifications` | Which devices get push messages |
| `/announcements` | Announce a change from the changelog with a card and, if wanted, a notification |
| `/apps`, `/apps/$clientId` | Apps connected through MCP, who uses them. Turn one off |
| `/webhooks` | Webhooks and their deliveries. Turn one on or off |
| `/ai` | How well AI entry works: results, waiting time, tokens, calls |
| `/checks` | Looks for data that can't be right, such as splits that don't add up. Changes nothing |
| `/audit` Ledger history | Every change to an expense, payment or tab |
| `/log` Admin log | Every change an admin made |
| `/system` | Health of the API, database, queues and scheduled jobs. Run a scheduled job now |

Everywhere: ⌘K searches people, tabs, expenses and apps, by name or id. `/` searches the page, `G` then a letter opens
a page, `?` lists the shortcuts. Filters, sorting and pages live in the URL. Lists export to CSV (up to 5,000 rows).

## Where things are

- `src/routes`: one file per page. `src/components/data-table.tsx`, `filters.tsx` and `common.tsx` are what pages are made of.
- `src/lib/labels.ts`: the words for codes from the database. A new action or status needs a line here.
- `packages/data/src/admin/`: the queries, one file per subject. `packages/rpc/src/procedures/admin.ts`: the endpoints.
- `packages/auth/src/admin-log.ts`: logs the calls that go to Better Auth directly (ban, open account, sign out).

## Env

| Var | Where | Notes |
| --- | --- | --- |
| `ADMIN_EMAILS` | api | Required. Comma-separated allowlist |
| `ADMIN_URL` | api | The admin dev server's origin (`http://localhost:3004`), added to CORS + trusted origins. Not needed in production |
| `VITE_PWA_URL` | admin build | Target for "Open app" while impersonating. Defaults to the admin's own origin |

## Dev

With test data and no secrets, from the repo root (sign in as `admin@example.test`, code `111111`):

```bash
.claude/skills/run-local/scripts/start.sh --admin
```

With your own env: `pnpm --filter=admin dev`. Tests: `pnpm --filter admin test`, and `pnpm test:db` for the queries.
