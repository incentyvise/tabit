# Features

A running list of features in the app.

## Platform

- Profile IANA timezone (Me): full zone list with suggested option at the top (from this device; no IP lookup); auto-saves on change; used for recurring rule calendar dates and date pickers; UTC when unset
- PWA on iOS, Android, web, macOS, Windows
- Updates install by themselves; a toast says so afterwards
- What's new: a card on Tabs and a dot in the bottom bar after a big feature (once per account), and the full list under You → What's new and at tabit.in/changelog, with an RSS feed. Entries are in `packages/shared/src/changelog.ts`
- Announcements: an admin picks a big change on the admin page, edits the words, tests it on their own devices and publishes it as a card, with or without a notification (at most one a day). Claude can write the draft over MCP, not publish it. People get the notification in their own daytime unless they've seen the change or switched these off under You → Notifications
- Blog (MDX file-based, routes /blog and /blog/[slug])
- Onboarding: welcome screen, one email-code form for sign-up and sign-in, invite previews before signing up, profile with detected currency and timezone, guided first tab, install and notification steps per device, and a getting-started checklist
- Change your email: confirmed with a code from the current address and one from the new address
- Self-hosting: one container, three required settings, sign-in codes by SMTP or Sequenzy (or printed in the log)
- Optional Rybbit analytics in the app (signed-in people are identified by email, with profile and usage traits and product events; no invite tokens, ids, expense details or amounts sent)

## Real-time

- Real-time notifications over the API's `realtime.subscribe` event stream; session cookie auth
- BullMQ notification queue: socket emit plus web push on every notification (push even when connected)
- Connection state (offline/reconnecting) shown as a line at the top of the app
- Web push type **`payment_reminder`**: sent when someone uses **Remind** on a direct tab or in a group's Settle up (the friend must owe you); deep link opens that tab
- Offline queue: friend/tab invite actions, expense CRUD, and settlements sync when back online (server wins on conflict)

## Social

- Poke your friends for fun, as often as you like: tap their face in their tab or on their page. Quick taps are sent as one push
- Sort friends by first name, most recent expense, or most expenses

## Tabs

- **Multi-currency (expenses and settlements)**: Both can be recorded in any supported currency; amounts convert to the tab's currency using Frankfurter rates by expense date or settlement date (same FX pipeline for both)—suited to travel and cross-currency groups
- Settlements have a settlement date (like expense date) used for FX conversion and shown in activity and detail views
- 1 on 1 tab (direct tabs with friends)
- **Payment reminders**: On a direct tab or in a group's **Settle up**, when the friend **owes you**, **Remind** opens a dialog of iOS-style push previews; pick a tone (`gentle`, `friendly`, `firm`, `blunt`, `urgent`, `overkill` — some are playful or very direct) then **Send reminder**. oRPC `friends.sendPaymentReminder` with `{ friendTabId, tone, groupTabId? }`; the server checks you are a member and are owed before publishing, and allows one per friend an hour. Push title/body copy is defined in `packages/models` (`getPaymentReminderPushCopy`, `PAYMENT_REMINDER_TONE_META`)
- On a direct tab, a “Shared tabs” section lists group tabs you share with that friend (above balances), each with your net balance in that tab (same wording as the tabs list: you’re owed / you owe / settled)
- Group tabs
- **Pairwise balances (group tabs)**: Balances section shows who owes whom after simplifying nets—your total (“You are owed / You owe”), debts involving you (“Alice owes you”, “You owe Bob”), and debts between other members (“Alice owes Bob”)
- **Placeholder friends (placeholder participants)**: add named stand-ins on a group tab before someone joins or has the app; they appear in splits, settlements, recurring templates, and balances like members. Tab owners can **merge** a placeholder into an existing member in one irreversible step (ledger, expense history, tab activity, and a notification to the merged user). Create, rename, and merge from the tab **Members** screen (`/tabs/:tabId/members`)
- Tab members can set expense currency via manage page
- Sort tabs by name, most recent expense, or most expenses
- Set currency when creating a new tab

## Expenses

- Recurring expenses per tab (including direct tabs): repeat every N days from an anchor date, monthly on a day of the month (short months use the last day), or on selected weekdays; frozen amount, currency, description, payer, participants, and split template; FX on each occurrence date; start/end dates and max post count; pause/resume; the api's recurring cron posts with idempotent occurrence keys; owner profile timezone drives schedule math; push and expense history explain posts from a rule with a link to edit the rule at `/expense/recurring/:id`. From add expense, "Make recurring" keeps the schedule in the form until you save; the API creates the rule and links that expense as the first occurrence in one transaction (expense date must be on or after the rule start).
- Split types when adding or editing manually: equal (default), shares, percentage (must total 100%), or custom amounts; split dialog uses tabs; weights are stored and shown on expense detail (e.g. `40%` or `2 shares`) for percent and shares splits
- Choose expense currency when adding or editing (defaults to tab currency); amounts convert to tab currency using Frankfurter ECB rates with server-side cache
- FX works for any supported pair (e.g. AUD expense on an INR tab): the server looks up cached rates by expense date and expense currency; on a miss it fetches from Frankfurter and stores the result so repeat use is fast
- The API prefetches latest EUR and USD rate maps on startup and once daily (Europe/Berlin) to warm the cache for those bases; other currencies are not prefetched but still convert on first need
- Filter tab expenses by All, I'm involved, I'm owed, I owe
- Search everything from the bottom bar (/search): friends, tabs, people in tabs, expenses, payments, amounts, repeating expenses, settings and shortcuts
- Search tab expenses by description (collapsible search next to the filter; server-side, debounced; results are expenses only)
- Add expense page (/expense/new) with Write and Form modes; Add in the bottom bar opens it
- Last used mode (Write or Form) persisted in user preferences
- AI expense entry by text or voice: reads uneven splits, dates, currencies and several expenses at once, asks when something is unclear, then opens the filled-in form. Nothing is saved until you tap Add expense
- AI entry is limited to 10 requests a minute and 100 a day per person
- Emoji reactions on expenses (add, remove, full emoji picker)
- New-expense notifications (push and real-time) name the **payer** (who paid), not only whoever logged the expense
- Notifications when someone reacts to an expense you're part of
- Expense audit logs
- Import from Splitwise (CSV): map people to members, existing placeholders, or new placeholders; rows keep their own currency

## Invites

- Invite friends with QR code
- Invite to tabs with QR code
- Links and QR codes work for anyone until they expire (30 days) or are reset; the sharer is notified when someone joins

## Admin console

- Overview that starts with what needs attention: overdue repeating expenses, failed jobs, failing webhooks, stopped workers
- Pages for growth, users, tabs, expenses, payments, repeating expenses, invites, jobs, notifications, connected apps, webhooks, AI usage, data checks, ledger history, admin log and system
- ⌘K search over people, tabs, expenses and apps; keyboard shortcuts; filters, sorting and paging in the URL; CSV export
- Admin log of every change an admin makes, with a required reason for opening someone's account, and notes on people and tabs
- Turn a connected app or webhook off and on; a turned-off app loses API and MCP access at once
- Retry, run, remove and pause background jobs; run a scheduled job now
- People's tabs, expenses and payments are read only

## Testing

- Comprehensive service layer tests (116+ tests across expense, tab, settlement, friend, user, tab-invite)
- Vitest with mocked data layer; authorization, validation, and business logic coverage
