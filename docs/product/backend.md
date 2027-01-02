# Backend, data model, and platform

How Tab works behind the PWA, read from source (November 2026). For screens see [pwa-screens.md](pwa-screens.md); for problems see [gaps.md](gaps.md).

## 1. Topology

| Unit | Path | Role |
| --- | --- | --- |
| api | `apps/api/src/index.ts` | Hono on 3001. `/health`, `/api/auth/*` (Better Auth), `/api/rpc/*` (oRPC `appRouter`, including the `realtime.subscribe` event stream), `/api/mcp`, `/api/v1` and `/api/export`, then the PWA at `/` and the admin at `/admin` (`src/static.ts`). CORS, request logging. Holds one Postgres `LISTEN tab_realtime` connection. |
| api background | `apps/api/src/background/index.ts`, `push-delivery.ts` | In the api process: BullMQ consumers (notifications, webhooks), realtime publish (`pg_notify`), web push, node-cron. Each cron takes a Postgres advisory lock so overlapping processes never run it twice. |
| pwa | `apps/pwa` | The app (`app.tabit.in`). |
| web | `apps/web` | Astro static site: marketing, blog, support (`tabit.in`). |
| admin | `apps/admin` | Admin console (`app.tabit.in/admin`). |

Layering: `packages/db` (Drizzle schema) → `packages/data` (queries) → `packages/services` (business rules, returns `ok()`/`err(msg, status)` from `services/src/types.ts`) → `packages/rpc` (oRPC procedures; `unwrap()` maps status to `ORPCError`). `packages/models` holds zod schemas and notification payloads. IDs (`packages/shared/src/id.ts`): cuid2 for users/auth, 8-char `createId` for app rows and tab-invite tokens, 5-char `createShortId` for friend QR tokens.

```mermaid
graph LR
  PWA -->|/api/rpc, /api/auth| API
  API -->|SSE realtime.subscribe| PWA
  API --> Services --> Data --> DB[(Postgres)]
  Services -->|BullMQ, schema bullmq| DB
  DB --> Background[api background jobs] -->|web push| Browser
  Background -->|NOTIFY tab_realtime| DB -->|LISTEN| API
```

## 2. Database (`packages/db/src/schema/auth.ts`, `app.ts`)

### Auth tables (Better Auth)
- **user**: `id`, `name` (nullable; Better Auth writes `""` on signup), `username` (unique, nullable), `email` (unique), `emailVerified`, `image`, `defaultCurrency` (nullable, no default), `timezone` (nullable IANA), `role` (`admin`/`user`), `banned`, `banReason`, `banExpires`, timestamps.
- **session** (token, expiry, UA, `impersonatedBy`; `ipAddress` is always null), **account** (unused password), **verification** (OTPs).

### App tables
| Table | Purpose / key columns |
| --- | --- |
| `friend_request` | `fromUserId`, `toUserId`, `status` pending/accepted/rejected |
| `pending_friend` | friend QR tokens: `token`, `userId`, `expiresAt` |
| `tab` | `name`, `isDirect`, `currency` (default USD) |
| `tab_member` | PK (`tabId`,`userId`), `role` owner/member |
| `tab_participant` | ledger identity: `kind` member/placeholder, `userId` (null for placeholders), `displayName`, `mergedIntoParticipantId`, `mergedAt` |
| `changelog_announcement` | big changes shown with a card and usually a notification: words, draft or published, how many people were notified |
| `tab_event` | tab activity; only `placeholder_merged` today |
| `recurring_expense_rule` | `status` active/paused_user/paused_needs_fix, `schedule` jsonb, `template` jsonb, `startsOn`, `endsOn`, `maxCount`, `postedCount`, `nextDueKey` |
| `recurring_expense_occurrence` | unique (`ruleId`,`occurrenceKey`) for idempotent posting |
| `expense` | `paidById`, `paidByParticipantId`, `amount` (tab currency), `currency`, `originalAmount`, `description`, `splitType`, `expenseDate`, `recurringRuleId`, `deletedAt` (soft delete) |
| `expense_split` | `participantId`, `userId`, `amount`, `weight` |
| `expense_reaction` | PK (`expenseId`,`userId`), emoji |
| `settlement` | from/to user + participant, `amount`, `currency`, `originalAmount`, `settlementDate` |
| `expense_audit_log`, `settlement_audit_log` | action + `changes` jsonb (no FK, survives deletes) |
| `pending_tab_invite` | tab link tokens: `token`, `tabId`, `createdByUserId`, `expiresAt` |
| `tab_invite_request` | in-app invite by username, pending/accepted/rejected |
| `fx_rate_snapshot` | cached Frankfurter (ECB) rates, unique (`rateDate`,`base`) |
| `push_subscription` | endpoint, keys, UA |
| `user_preference` | PK (`userId`,`key`), text `value`; `add_expense_preference`, and `onboarding` (JSON `{v: 1, intent?, dismissedAt?}`, `packages/models/src/onboarding.ts`; only accounts that went through onboarding v2 have it) |
| `admin_action` | What admins changed: who, what, about whom, why, and their notes |
| `ai_usage_event` | AI parse telemetry (outcome, tokens, latency, confidence) |
| `api_key` | hashed keys; nothing authenticates with them yet |

There is **no notifications table**. Notifications are fire-and-forget (queue → realtime stream + push). `notifications.listMissed` only re-reads pending friend requests and tab invites.

## 3. Auth (`packages/auth/src/index.ts`, Better Auth)
- **Email OTP only.** No passwords, no social providers. OTP valid 5 min, 3 attempts. Login and signup are the same server flow; an unknown email creates a user.
- Sessions last 365 days. Cross-subdomain cookies when `BETTER_AUTH_COOKIE_DOMAIN` is set. Trusted origins come from `PUBLIC_URL` and the optional address settings, plus localhost in development.
- **Changing an email** uses Better Auth's own endpoints (`emailOTP({ changeEmail })`): a code to the current address, then `request-email-change` sends one to the new address, and `change-email` saves it. Nothing is sent to an address that already has an account; the screen says so in general terms. Someone who lost their current address can't change it themselves. Admin rights follow the address: an admin who changes theirs needs the new one in `ADMIN_EMAILS`. Other devices stay signed in.
- Extra user fields: `username`, `defaultCurrency`.
- Admin plugin: `/admin/*` endpoints gated by the `ADMIN_EMAILS` allowlist; 1-hour impersonation. Calls that change something are written to `admin_action`.
- `databaseHooks.user.create.after` only posts a Discord webhook ("New user: {email}").
- **Email (SMTP or Sequenzy):** only OTP emails — "Sign in to Tab: {otp}", "Change your email for Tab: {otp}" and "Verify your new email for Tab: {otp}". The templates are React Email components in `packages/emails`, sent as HTML (SMTP also gets a plain text version), with Sequenzy's open and click tracking off. Without a provider the OTP is printed in the container log. No welcome, invite, digest, or reminder emails.
- **Sequenzy sync (optional):** with `SEQUENZY_API_KEY` and `SEQUENZY_SYNC_ENABLED=true`, an hourly cron (`packages/services/src/sequenzy-sync.ts`) copies each person's name, email, username, timezone, currency, onboarding intent, counts and last active day, plus events: `user.signed_up`, `tab.created`, `tab.joined`, `friend.added`, `expense.first_created`, `expense.fifth_created`, `settlement.recorded`. Never amounts, descriptions, tab names or other people's details. It reads the database instead of hooking into services, so the first run is also the backfill. It must not cause emails: everything it sends is at least 2 hours old, which Sequenzy files as history. `sequenzy_sync` remembers what was sent, including the address, so a changed email moves the existing contact. Deleting someone in Tab doesn't delete them in Sequenzy.

## 4. What happens on first signup
1. Email + OTP → user row: `name=""`, `username=null`, `defaultCurrency=null`, `timezone=null`, `emailVerified=true`. 365-day session. Discord webhook. Nothing else.
2. Defaults resolve lazily: currency `defaultCurrency ?? "USD"` (`packages/data/src/user.ts`); timezone falls back to UTC. Onboarding and the time zone page suggest the device's own timezone.
3. PWA gate sends the user to `/onboarding` until name and username are set. That step also saves the detected currency and timezone. Everything after it is optional.
4. Admin funnel (`packages/data/src/admin.ts` `overview()`): signedUp → profileComplete (username set) → joinedTab → firstExpense → fiveExpenses → settledUp. Derived from tables, not events.

## 5. Friends (`packages/services/src/friend.ts`)
A friendship is a direct tab; `tab.createDirect` is idempotent.
- **Search:** `friends.search({q, includeFriends})` — ≥3 chars, `ILIKE` on **username only**, 10 results, excludes self (and friends unless asked).
- **Search everything:** `packages/data/src/search.ts`. Every word must match the entry's description, amount, currency, people (name or username, never email) or tab.
- **Requests:** `sendRequest({username})` (errors: not found, self, already friends, duplicate, reverse pending) → `friend_request` notification. `acceptRequest` creates the direct tab (accepter's currency) and notifies the sender. `rejectRequest` is silent. Requests never expire.
- **QR/link:** `getToken` requires a username; reuses a token with at least 7 days left or mints a 5-char token valid 30 days → `${PWA_URL}/invite?user=<username>&qr=<token>`. `addByToken` creates the direct tab (scanner's currency), leaves the token usable, and notifies the owner (`friend_request_accepted` with `viaLink`). `resetToken` revokes all the user's links and returns a new one. `previewToken` is **public** (name and username, never email).
- `poke({friendTabId, count})`, and `pokePerson({userId, count})` for anyone in your tabs: for fun, no limit. `count` is how many quick taps one push stands for.
- `sendPaymentReminder({friendTabId, tone, groupTabId?})`: only when the friend owes the caller, on their direct tab or, with `groupTabId`, in that group (simplified debts). One per friend an hour.

## 6. Tab invites (`packages/services/src/tab-invite.ts`)
- **Link/QR:** `getToken({tabId})` (members only) reuses a token with at least 7 days left or mints an 8-char token valid 30 days; each member has their own → `${PWA_URL}/invite?type=tab&token=…`. `getByToken` is **public** (tab name, inviter, member count, up to 4 member ids for avatars). `joinByToken` adds the user, leaves the token usable, and notifies the link's creator (`tab_invite_accepted`).
- **Revoking:** `resetToken({tabId})` (any member) revokes **every** link of the tab, not only the caller's. Removing a member does the same, so they can't walk back in with an old link. Shared helpers: `packages/services/src/invite-link.ts`.
- **Joining a tab auto-friends every existing member** (`addUserToTabAndCreateFriendships` creates a direct tab per pair).
- **By username:** `sendRequest({tabId, username})` → `tab_invite` notification; `acceptRequest` joins + notifies inviter (`tab_invite_accepted`); `rejectRequest` silent.
- **By email:** `tabs.addMember({email})` adds an **existing** user immediately, no consent, no notification. Not exposed in the PWA UI.
- **Email invites to non-users do not exist.**

## 7. Placeholders and merge
- Any member can create/rename placeholders (`tabs.createPlaceholder`, `renamePlaceholder`).
- `tabs.mergePlaceholder` is **owner-only**; target must already be a member. One transaction (`packages/data/src/tab-participant.ts` `mergePlaceholderIntoMember`) reassigns payers, merges splits (summing if the target already had one), rewrites settlements and recurring templates, writes `tab_event` + audit rows, marks the placeholder merged. Irreversible. Notifies the target.
- No automatic matching or invitee-driven "claim this placeholder" flow.

## 8. Services and rules
- **Tabs** (`services/src/tab.ts`): membership required for reads. `create` validates currency (falls back to default/USD), creator is owner. Any member can rename (group only) or change currency. Any member can remove any other member; removing yourself says "Use leave" but **no leave procedure exists**. No delete tab.
- **Expenses** (`services/src/expense.ts`): any member can edit/delete/restore any expense. Payer must be a participant; ≥1 in split; payer can't be the only one. FX via Frankfurter by expense date. `create` can create a recurring rule and link the expense as occurrence #1. `createBulk` for CSV import. Reactions ≤32 chars. Audit log.
- **Settlements** (`services/src/settlement.ts`): payer ≠ payee; FX supported; record/update/delete with audit.
- **Recurring** (`recurring-expense.ts`, `recurring-schedule.ts`): any member can create; owner updates/deletes (delete only before first post). `runTick` every 15 min posts due occurrences idempotently in the owner's timezone; failures → `paused_needs_fix` + `recurring_rule_needs_fix` push.
- **User** (`user.ts`): `updateProfile` (name ≤64, currency, timezone), username check/update (lowercased), preferences.
- **Profile pictures** (`picture.ts`): stored in Postgres (`user_picture`), so self-hosting needs no file storage. The app resizes to a 512 px JPEG (usually under 100 KB); the server only accepts JPEGs up to 1024 px and 500 KB, 30 changes an hour. Every RPC body is capped at 10 MB (`apps/api/src/lib/rpc-body-limit.ts`). A new picture gets a new id and is served from `GET /api/pictures/:id` (`apps/api/src/pictures.ts`), signed-in people only, cached by the browser for a year. The app asks for ids in batches (`apps/pwa/lib/use-picture.ts`); without a picture it draws a face from the user id. Better Auth's `user.image` is not used: people can set it to any address.
- **FX** (`fx-rate.ts`, `integrations/frankfurter.ts`): cached snapshots; EUR/USD warmed daily.

## 9. Notifications (`packages/models/src/notification.ts`)
16 types: `friend_request`, `tab_invite`, `friend_request_accepted`, `tab_invite_accepted`, `expense_added`, `expense_updated`, `expense_deleted`, `expense_restored`, `expenses_bulk_imported`, `poke`, `payment_reminder`, `expense_reaction`, `recurring_rule_needs_fix`, `placeholder_merged`, `settlement_changed`, `new_feature`.
- Expense notifications go to other user-backed participants (added/updated: all members except actor; deleted/restored/reaction: payer + split users).
- `settlement_changed` goes to all members over the realtime stream; push only to payer/payee.
- `new_feature` announces a big change: push only, normal urgency, dropped after 4 h. An admin publishes it on the admin page; deploys never do. `announcementService` (`packages/services/src/announcement.ts`) allows each change once and one notification every 24 h (`changelog_announcement`). It goes to people with a device who haven't seen the change, had joined before it and didn't switch it off (`changelog_push` = `off`), between 10:00 and 20:00 in their time zone (UTC without one). That is checked again on delivery.
- Background jobs also emit client-only `push_resubscription_required` after pruning dead subscriptions.

## 10. Queue and background jobs
- BullMQ `notifications` queue (`packages/queue/src/notifications.ts`): 3 attempts, exponential backoff, concurrency 10, Discord alert on final failure.
- BullMQ runs on its PostgreSQL backend (schema `bullmq`, created on first connect). `DATABASE_URL` must be a direct connection: queue consumers and the realtime listener use `LISTEN`/`NOTIFY`.
- Realtime: background jobs `pg_notify('tab_realtime', {u, p})` (payloads over 7.5 KB become `{type: "resync"}`); each api instance LISTENs and fans out by user to `realtime.subscribe` streams (oRPC event iterator, SSE, keep-alive every 5 s, Better Auth session cookie). A stream yields `{type: "ready"}` first; after the listener reconnects every open stream gets `{type: "resync"}`.
- Rate limits, cooldowns and webhook marks are Postgres tables (`rate_limit`, `webhook_announced` UNLOGGED; `webhook_notified`); a cron prunes expired rows every 10 minutes.
- Web push (VAPID) to ≤10 subscriptions per user, sent even when connected; TTL 24 h, urgency high; prunes 404/410.
- Cron: FX warm `0 16 * * *` Europe/Berlin (+ on startup); recurring tick `*/15 * * * *`.

## 11. oRPC procedures (`packages/rpc/src/router.ts`)
All require a session unless noted.

| Namespace | Procedures |
| --- | --- |
| `friends` | `getPendingRequests`, `sendRequest`, `acceptRequest`, `rejectRequest`, `getToken`, `resetToken`, `previewToken` (**public**), `addByToken`, `search`, `list`, `poke`, `sendPaymentReminder` |
| `tabInvites` | `getByToken` (**public**), `joinByToken`, `getToken`, `resetToken`, `getPendingRequests`, `sendRequest`, `acceptRequest`, `rejectRequest` |
| `tabs` | `list`, `get`, `create`, `update`, `addMember`, `removeMember`, `getBalances`, `getSharedGroupTabs`, `createPlaceholder`, `renamePlaceholder`, `mergePlaceholder`, `listSettlements`, `getSettlement`, `getSettlementAuditLog`, `recordSettlement`, `updateSettlement`, `deleteSettlement` |
| `expenses` | `list` (filter, search, paging), `fxPreview`, `get`, `getAuditLog`, `create`, `createBulk`, `update`, `delete`, `restore`, `addReaction`, `removeReaction` |
| `recurringExpenses` | `listForTab`, `get`, `createForTab`, `update`, `delete` |
| `activity` | `list` |
| `search` | `entries({query, limit, offset})` (expenses, payments and merges in all of the user's tabs), `directory({query})` (people in group tabs, repeating expenses) |
| `profile` | `update({name?, defaultCurrency?, timezone?})`, `pictures({userIds})`, `setPicture({picture})`, `removePicture` |
| `preferences` | `get` (incl. `onboarding`), `update` |
| `username` | `check`, `update` |
| `push` | `subscribe`, `unsubscribe`, `test`, `testTabInvite` |
| `notifications` | `listMissed({since})` |
| `ai` | `draftExpense({text, tabId?, timeZone?, parsed?, answers?})`, `addExpense({text})` (older app versions only) |
| `admin` | Everything behind the admin console, listed by page in [apps/admin/README.md](../../apps/admin/README.md) (guarded by `ADMIN_EMAILS`) |

### Data export (`apps/api/src/export.ts`)
Plain Hono GET routes (not oRPC) so the browser gets a named file. Cookie session auth, Postgres rate limit (`consumeRateLimit`).
- `GET /export`: the user's ZIP (5/hour). `GET /export/tabs/:tabId`: one tab's CSV (60/hour, member only, UTF-8 BOM for Excel).
- Rows come from `userExport` in `packages/data/src/export.ts`: every tab the user is a member of, whole (all members' expenses, deleted expenses, settlements, recurring rules, audit logs, tab events, reactions), plus their profile, picture, preferences, sign-in providers, sessions (no tokens), push devices (no endpoint/keys), connected apps, AI usage and friend requests. Other people are only ever selected as id, name and username.
- Shaping is pure in `packages/services/src/export.ts` (`buildExportDocument`, `buildTabCsv`, `buildExportZip`), JSON `schemaVersion: 1`. CSV balances follow placeholder merges and match `getBalancesForTab`. Text cells starting with `= + - @` are prefixed with `'` so spreadsheets don't run them as formulas.

## 12. AI expense parsing (`packages/rpc/src/ai`, `packages/rpc/src/procedures/ai.ts`)
AI in the app is only for recording expenses, because the project pays for each call.

- **`draftExpense`** never saves. It returns drafts for the normal form, or one question. The app saves through `expenses.create`.
- **Read** (`extract.ts`): `deepseek/deepseek-v4.1-flash-1214` through OpenRouter (`model.ts`, key in `OPENROUTER_API_KEY`), with the Vercel AI SDK's structured output. Only hosts that enforce the JSON schema and don't train on prompts are used. Why this model: [ai-model-comparison.md](../ai-model-comparison.md). The model copies what the text says; `toParsedExpense` and `dates.ts` work out dates, who shares, and names the model completed on its own. The prompt lists the user's 100 most recently used tabs and their people, placeholders included, as short refs (`P1`, `T1`). Ids and email addresses aren't sent.
- **Resolve** (`resolve.ts`): no AI. Checks every tab and person against the user's own, works out shares and rounding, and picks the date and currency. An exact name match beats the model's choice, so two people called Sam always leads to a question. If the shares don't add up it falls back to an equal split with a warning.
- **Questions:** at most two per expense, plus the tab, which a draft can't do without. The app sends the model's reading back as `parsed` with the `answers`, so answering makes no second AI call. `parsed` is untrusted and is checked again each time.
- **Limits** (`limits.ts`): 10 requests a minute and 100 a day per person (`AI_RATE_LIMIT_PER_MIN`, `AI_RATE_LIMIT_PER_DAY`), 2,000 characters, 10 expenses per text. Requests are allowed when the rate-limit table is unreachable, so set a credit limit on the OpenRouter key.
- **`addExpense`** saves an equal split straight away. Only app versions from before `draftExpense` call it. Remove it once `ai_usage_event` shows no `add_expense` for 30 days.
- Every AI call logs an `ai_usage_event`, as `draft_expense` or `add_expense`. For drafts, `errorMessage` says which field had to be asked for, never names.
- **Examples:** `pnpm --filter rpc eval:ai [model]` runs about 100 sentences against the real model and fails under 95% or on any unflagged wrong amount. It costs money, so it isn't part of `pnpm test`.

## 13. Admin (`apps/admin`)
Email-OTP login; overview (counts, funnel, recent signups, volume by currency), users (sessions, ban, impersonate), tabs, expenses, audit, recurring, queue (retry failed jobs), announcements (pick a change, edit the words, test on your own devices, publish with or without a notification), AI usage, system health.

Admins also get two MCP tools, `list_announcements` and `draft_announcement` (`packages/mcp/src/tools/admin.ts`). They are registered only when the token's user is in `ADMIN_EMAILS`, checked on every request; nobody else sees them. Testing, publishing and notifying are only on the admin page.

## 14. Landing site (`apps/web`)
- Astro, built to static HTML and served by Cloudflare Workers with no server code. Setup and deployment: `apps/web/README.md`.
- Pages (`src/pages/`): `/` (copy and FAQ in `src/lib/home-content.ts`), `/blog` (MDX in `src/content/blog/`, one post), `/guides`, `/tools`, `/support`, `/404`, `/sitemap.xml`, `/llms.txt`, `/og/*.png` (share images drawn at build time).
- Guides are MDX in `src/content/pages/`, where the file path is the URL: `/splitwise-alternative`, `/open-source-splitwise-alternative`, `/mcp`, `/guides/{import-from-splitwise,splitwise-free-limit,splitwise-pro-cost,how-splitwise-works,is-splitwise-safe,best-bill-splitting-apps,how-to-split-rent,roommate-agreement}`, `/compare/{tricount,venmo-groups}-vs-splitwise`. `/guides` lists them by section (`src/lib/guide-groups.ts`). The roommate agreement files are in `public/downloads/`.
- Competitor facts for the comparison tables are in `src/lib/competitors.ts`, each app with its sources and the date checked. Recheck every quarter.
- Calculators: `/tools/{bill-split,rent-split,trip-expense}-calculator`. The maths is in `src/lib/calculators.ts`; the trip calculator uses the app's own `simplifyDebts` from `packages/shared`. Inputs stay in the browser, and a shared link carries them in the URL fragment, which isn't sent to the server or analytics.
- App screenshots are in `src/assets/app/`, also used by the root README. Retake them when those screens change.
- Sign-up links go to `app.tabit.in/signup?ref=…` (`signupUrl` in `src/lib/config.ts`): `landing-{nav,home,import,story,cta,blog}`, `alt-splitwise`, `alt-open-source`, `guide-{import,free-limit,pro-cost,how-splitwise,splitwise-safe,best-apps,split-rent,roommate-agreement}`, `compare-{tricount,venmo}-splitwise`, `mcp`, `calc-{bill,rent,trip}`. "Sign in" goes to `app.tabit.in`.

## 15. Analytics and observability
- **Marketing site:** Rybbit script (when env is set). Visitors are not identified.
- **PWA:** Rybbit events via `apps/pwa/lib/analytics.ts`, off unless both `VITE_RYBBIT_SCRIPT_URL` and `VITE_RYBBIT_SITE_ID` are set at build time. Use a separate Rybbit site from the marketing one.
  - Rybbit's own script is **not** loaded: it sends full URLs, and ours carry invite tokens and OAuth parameters. The app posts to the same server's `track` endpoint with the route template (`/tabs/:tabId`), only `ref`/`utm_*` query parameters, and the origin of external referrers. No ids, expense descriptions, amounts, tab names or other people's details.
  - Signed-in people are identified by email, sent as Rybbit's `user_id` (`identify` endpoint, then on every event). It is kept in local storage, so events sent before the session loads carry it, and removed on sign-out. Admin impersonation sessions are not identified.
  - Traits (`lib/use-identify-user.ts`): `username`, `name`, `email`, `signed_up_at`, `default_currency`, `timezone`, `onboarding_intent`, `add_expense_mode`, `group_tabs`, `friends`, `uses_installed_app`. Counts and preferences come from data the app has already loaded.
  - Events: pageviews; `onboarding_step_viewed` / `_completed` / `_skipped` `{step, entry, platform}`; `invite_link_shared` `{kind, method}`. Actions, sent once the server accepts them (mostly from `lib/api.ts`):
    - Expenses: `expense_created` `{method, split, people, foreign_currency, recurring}`, `expense_edited` / `_deleted` / `_restored`, `expense_reaction_added`, `expenses_imported` `{imported, failed}`, `recurring_expense_updated` / `_deleted`, `ai_expense_drafted` `{drafts}`, `ai_expense_question`.
    - Settling: `settlement_recorded` / `_edited` / `_deleted`, `payment_reminder_sent` `{tone}`, `friend_poked`.
    - People: `tab_created` `{currency}`, `tab_joined` `{via}`, `tab_invite_sent`, `friend_request_sent`, `friend_added` `{via}`, `placeholder_added`, `placeholder_merged`.
    - Device: `app_installed`, `app_update_downloaded` `{seconds}`, `app_update_failed` `{seconds}` (at most one a day per device; both without `seconds` if the app was in the background or opened during the download), `notifications_enabled`, `data_exported` `{scope}`.
    - Every event also has `platform`.
- **The API** has no product analytics. Measurement there is OpenTelemetry structured logs with `event:` names (`friend.request.sent`, `friend.token.added`, `tab.created`, `tab.joined`, `tab.invite.accepted`, `expense.created`, `tab.placeholder.merged`, `user.username.updated`, …), the SQL funnel in admin, and the Discord signup webhook.
