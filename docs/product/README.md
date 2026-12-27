# Tab product documentation

Reference docs for how Tab works today, written from the source (November 2026, updated for the UI refresh in December 2026). Start here, then go deeper:

| Doc | What it covers |
| --- | --- |
| [pwa-screens.md](pwa-screens.md) | Every PWA screen: controls, copy, empty states, dialogs, realtime/offline behavior, push notifications |
| [backend.md](backend.md) | Topology, database schema, auth, services and business rules, oRPC procedures, queue and background jobs, AI parsing, admin, landing site, analytics |
| [gaps.md](gaps.md) | Known gaps, bugs, and inconsistencies found while documenting, with file references |
| [../onboarding/proposal.md](../onboarding/proposal.md) | Onboarding flow for web and mobile browsers: design, decisions, and how the build differs |

Related: [ai/FEATURES.md](../../ai/FEATURES.md) (running feature list), [ai/SOUL.md](../../ai/SOUL.md) (conventions), [docs/audit-2026-10.md](../audit-2026-10.md).

## What Tab is

Tab is an open-source, self-hostable Splitwise alternative. People record shared expenses, Tab works out who owes whom, and people record settlements when they pay each other back. The hosted instance is free (donation supported) at `app.tabit.in`; the marketing site is `tabit.in`.

It ships as a single installable PWA (iOS, Android, desktop). There are no native apps.

## Core concepts (glossary)

| Term | Meaning |
| --- | --- |
| **User** | An account identified by email. Sign-in is email OTP only (no passwords, no social login). Has a display name and a unique **username** (5-12 chars, `[a-z0-9_]`, stored lowercase). |
| **Tab** | A ledger shared by members. Has a name and a currency. Two kinds: |
| ↳ **Direct tab** | A 1-on-1 tab between two users. **A friendship is a direct tab**; there is no separate friends table. Listed on the Tabs page with the friend's name. |
| ↳ **Group tab** | A named tab for any number of people (trip, flat, couple). Listed on the Tabs page. Its creator is the **owner**. |
| **Member** | A user in a tab (`owner` or `member`). |
| **Participant** | The ledger identity used in splits/payers/settlements. Every member has one; **placeholders** are participants without an account. |
| **Placeholder** | A named stand-in ("Sam") on a group tab for someone not on Tab yet. Counts in splits, settlements and balances. The owner can later **merge** it into a real member (irreversible). |
| **Expense** | Who paid, how much, for what, split between participants. Split types: equal, shares, percent, custom. Can be in a different currency than the tab (converted with ECB rates by expense date). Soft-deleted and restorable. |
| **Settlement** | A recorded payment from one participant to another ("A paid B"). Hard-deleted. |
| **Balance** | Net position per person; group tabs show simplified debts ("A owes B"). |
| **Recurring rule** | A template that auto-posts an expense on a schedule (monthly day, every N days, weekdays), evaluated in the owner's timezone. |
| **Poke** | A playful push to a friend, as often as you like. Never about money. |
| **Payment reminder** | A push to a friend who owes you, on a direct tab or in a group, at most once an hour, in one of six tones from gentle to "overkill". |
| **Invite link / QR** | Tokens that add a friend (`/invite?user=…&qr=…`) or join a group tab (`/invite?type=tab&token=…`). Anyone can use a link until it expires (30 days) or is reset. |

## Feature map

- **Splitting:** direct + group tabs; equal/shares/percent/custom splits; multi-currency expenses and settlements with FX preview; recurring expenses; placeholders + merge; simplified debts; spending chart (bar/donut, time ranges); filters (involved/owed/owe/settlements) and server search.
- **Logging:** `/expense/new` with **Write** (text or voice, read by an AI model, then checked before saving) and **Form** modes; preference remembered.
- **Social:** friend requests by username, friend QR/link, tab invites by username or link/QR, pokes, payment reminders, emoji reactions.
- **History:** audit logs on every expense and settlement; global Activity feed.
- **Import:** Splitwise CSV import into a group tab (map people to members or placeholders, duplicate detection, preview).
- **Export:** "Download my data" on `/me` (ZIP: complete `tabit-data.json` + a Splitwise-format CSV per tab + README), and "Download as a spreadsheet" for one tab on its Manage page. The CSVs re-import with the Splitwise importer.
- **Platform:** installable PWA, web push (with Accept/Reject actions for requests), realtime via server-sent events (oRPC), app badge, periodic background sync, offline read cache (IndexedDB), update prompt.
- **Settings (`/me`):** name, username, default currency, timezone, voice input language + auto-start, push enable/test, connected apps, data export, friend QR, clear saved data.
- **Onboarding:** `/welcome`, invite previews, guided first tab, install and notification steps per device, getting-started checklist.
- **AI apps:** MCP server with OAuth; manage access under **Connected apps** on `/me` (see the root README).
- **Ops:** admin console (`app.tabit.in/admin`) with funnel, users, tabs, queue, AI usage, system health.

## Monorepo at a glance

```
apps/pwa       Vite + React + TanStack Router PWA (app.tabit.in)      port 3003
apps/api       Hono: /api/auth + /api/rpc + /api/mcp + the PWA and admin, queue consumers, push, cron  port 3001
apps/web       Astro static website + blog (tabit.in)
apps/admin     Admin console (app.tabit.in/admin)
packages/      db → data → services → rpc, mcp; models, auth, queue, shared, otel
```

See [backend.md](backend.md) for details.
