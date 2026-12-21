# PWA screen reference

Screen-by-screen reference for `apps/pwa`, read from source (November 2026, updated for onboarding v2 in December 2026). Quoted UI copy is exact. Paths are relative to `apps/pwa` unless noted. Known problems are collected in [gaps.md](gaps.md).

## Contents

0. [App shell and global behavior](#0-app-shell-and-global-behavior)
1. [Welcome, sign-in, invite, onboarding](#1-welcome-sign-in-invite-onboarding)
2. [/tabs](#2-tabs-tabs-list) · [/tabs/new](#3-tabsnew-create-tab) · [/tabs/:tabId](#4-tabstabid-tab-detail) · [manage](#5-tabstabidmanage) · [members](#6-tabstabidmembers) · [expense detail](#7-expense-detail) · [settlement detail](#8-settlement-detail)
3. [/expense/new](#9-expensenew-log-expense) · [/expense/recurring/:ruleId](#10-expenserecurringruleid)
4. [/friends](#11-friends) · [/friends/addFriend](#12-friendsaddfriend) · [/friends/add-by-qr](#13-friendsadd-by-qr)
5. [/activity](#14-activity) · [/me](#15-me-profile-and-settings)
6. [Preferences](#16-preferences) · [Push notifications](#17-push-notifications)

---

## 0. App shell and global behavior

### Routing and gating
- TanStack Router file routes in `src/routes/`. Page components live in `app/`.
- Everything except `/welcome`, `/login`, `/signup`, `/invite`, `/oauth/*` sits under `/_authenticated` (`src/routes/_authenticated.tsx`):
  - Signed out → `/login?callbackURL=<path+query>`. Exception: opening `/` on a device that has never signed in → `/welcome`.
  - `needsProfileSetup(user)` (`lib/profile.ts`: empty name **or** username) → `/onboarding?returnTo=…`.
  - Session loading → `LoadingScreen` (centered 128px app icon).
  - Starts the realtime stream (`lib/use-notifications.ts`), app badge (`lib/use-app-badge.ts`), periodic sync (`lib/use-periodic-sync.ts`); `ensureCacheOwner` wipes the cache if a different user signs in; `syncPush` re-registers this device for push if permission was given; requests persistent storage.
- `/` → `/tabs`. Unknown routes → `app/not-found.tsx` (checks for a newer build first, else "404 / Page not found / Go home").
- Route loaders prefetch without blocking (`src/lib/route-loaders.ts`); links preload on intent. View Transitions cross-fade (off under reduced motion). Scroll restored on back/forward.

### Root wrappers (`src/routes/__root.tsx`, `src/providers.tsx`)
- Dark mode only: `class="dark"` on `<html>` in `index.html`, one set of colours in `src/globals.css`.
- React Query cache persisted to IndexedDB for 7 days (`src/lib/query-client.ts`, `src/lib/persister.ts`); invite tokens are never persisted. `staleTime` 5 min, refetch on focus, no retry on 4xx.
- Every write through `lib/api.ts` `mutate()` reports a change kind (`tab`, `reaction`, `tabList`, `membership`, `recurringRule`, `preferences`, `profile`) and invalidates matching queries (`src/lib/cache-sync.ts`).
- Global tap haptic (`lib/vibrate.ts`): 15 ms vibration on Android, hidden-switch Taptic trick on iOS 17.4+; opt out with `[data-no-haptic]`.
- `LeaveForNotificationDialog`, Sonner `Toaster`, `registerOfflineSyncListeners()`.

### Top navbar (`app/(app)/components/top-navbar.tsx`, `lib/stores/nav-store.ts`)
- **Logo mode** on `/tabs`, `/friends`, `/activity`: logo → `/tabs`; right side **"+ Tab"** (`/tabs`) or **"+ Friend"** (`/friends`).
- **Title mode** elsewhere: back arrow (history or page fallback), animated centered title (tab pages add an icon and up to 2 member avatars + "3+" chip), right side ⚙ "Manage tab" on `/tabs/:id` or red **"Log Out"** on `/me` (no confirmation; stops push on this device, clears cache, offline queue and unsaved forms).

### Bottom navbar (`app/(app)/components/bottom-navbar.tsx`)
Floating frosted pill: **Friends · Tabs · (+) · Activity · Me (avatar)**.
- **+** → `/expense/new`, or `/expense/new?tabId=…` when on a tab page.

| Slot | Badge | Meaning |
| --- | --- | --- |
| Friends | red count (max "9+") | pending incoming friend requests |
| Tabs | red count | pending tab invites |
| Me | red dot | push needs re-enabling (automatic repair failed) |

- Animated ring around the pill while the realtime stream is reconnecting.

### Offline, updates, realtime
- **Offline banner** (`offline-banner.tsx`): "You’re offline · showing saved data". Failed navigations fall back to `public/offline.html`.
- **Update** (`src/lib/sw-update.ts`, `lib/update-guard.ts`): silent, no UI. A new build downloads in the background and is applied with a reload right after opening or resuming (first 5 s, if untouched), when the app goes to the background, or on a screen change (unless a toast is showing). Never while a save is running, a dialog or file picker is open, or something typed is unsaved. Checks on focus, `pageshow`, visibility, reconnect, route change (≤1/min), every 30 min. Chunk-load failures trigger update/reload (≤1 per 30 s).
- **Realtime** (`src/lib/realtime-manager.ts`): oRPC event stream `realtime.subscribe` (SSE), unlimited reconnects (1-30 s with jitter; immediately on `online` or when the page becomes visible), stops on `UNAUTHORIZED`. Each event invalidates only affected queries (`src/lib/invalidate-notification.ts`); full refetch after reconnect and on `resync`. No in-app toasts for events. On `push_resubscription_required` the affected device subscribes again by itself; only if that fails: "Push notifications need to be re-enabled" + **Settings**.
- **Unsaved forms** (`lib/form-drafts.ts`): a new expense, the AI text and a new settlement are kept in localStorage for 24 h in case the page dies (iOS closing the app, a notification tap that reloads). Reopening the form fills it in: "We kept your unsaved expense/settlement". Leaving the form inside the app discards it.
- **Optimistic updates:** only Poke. Everything else waits for the server.
- **Offline queue** (`lib/offline-queue.ts`, `lib/offline-sync.ts`, `src/sw.ts`): only the Accept/Reject buttons on push notifications. Queued in IndexedDB, replayed on launch, on resume, on reconnect or by background sync; given up after 3 server errors (being offline or signed out doesn't count). Expenses/settlements are not queued.
- **App badge:** pending friend requests + tab invites (each excluded while you're on its page).
- **Periodic sync:** `check-notifications` every ≥12 h (Chromium installed apps); calls `notifications.listMissed` and shows local notifications for missed requests/invites.

---

## 1. Welcome, sign-in, invite, onboarding

Full design and reasoning: [../onboarding/proposal.md](../onboarding/proposal.md). These screens share `components/onboarding/flow-shell.tsx`: one column with the buttons pinned at the bottom on phones, form plus a sample-tab preview on wider screens.

### `/welcome` (`app/welcome/page.tsx`)
First screen for someone signed out on a device that has never signed in. One promise, a sample tab, a button into sign-up and a link for existing accounts.

### `/login`, `/signup` (`app/auth/auth-form.tsx`)
The same neutral form: an unknown email creates an account, a known one signs in.
1. **Email:** "What's your email?" → **Continue with email**.
2. **Code:** "Check your email". Six digits, `autocomplete="one-time-code"`, submits itself on the sixth digit. Resend after 30 s. Going back and entering the same address within that time reuses the last code.
- `callbackURL` is kept throughout. A signed OAuth query (connecting an AI app) changes the copy to "Sign in to connect an app" and returns to the consent screen.
- OTPs expire in 5 min.

### `/invite` (`app/invite/page.tsx`)
`?type=tab&token=…` or `?user=…&qr=…` (friend). Works signed out.
- Shows who sent it and what it's for ("{inviter} invited you to {tab}", member avatars and count) with **Join {tab}** / **Add {name}** and **Not now**. Nothing happens until the person taps.
- Signed out: the tap is remembered for the browser session (`lib/pending-invite.ts`), then sign-up, profile, and the join happens on its own.
- Expired or reset link: "This invite link doesn't work any more". Your own friend link: "This is your own link".

### `/onboarding` (`app/(app)/onboarding/page.tsx`)
Rendered without navbars. New accounts go through:
1. **Profile** (required): name, username suggested from the name and checked live, detected currency and timezone with **Change**.
2. **Invited:** joins the tab or friend, then step 5.
3. **Not invited:** "What are you splitting first?": trip, home, one friend, moving from Splitwise, or just exploring.
4. **First tab:** name and currency → "Who's in?" (invite link and QR, username search, add by name as a placeholder). "One friend" shows the friend link instead. Skippable.
5. **This device:** install (phones), then notifications where the browser supports them. Skippable, asked once per device.

`?step=install` and `?step=notifications` open one step from the checklist; `?step=device` runs whatever this device hasn't been asked yet (signing in on a new device, first launch of the installed app).

| Device | Install step | Notifications step |
| --- | --- | --- |
| iPhone/iPad browser | Illustrated Add to Home Screen steps | On first launch of the installed app |
| Android browser | **Install Tab** (native prompt), or menu steps | Yes |
| In-app browser (Instagram, Gmail, …) | Copy the link and open it in a real browser | No |
| Computer | Not in the flow; in the checklist if the browser offers it | Yes |
| Installed app | No | Yes |

---

## 2. `/tabs`: Tabs list
`app/(app)/tabs/page.tsx`, `components/tab-list-item.tsx`, `lib/tab-sections.ts`

Lists **group tabs only** (direct tabs are on `/friends`).
1. **"Tab invites"** (when pending): "Invite to join {tab}", "by {name} @{username}", relative date, **Reject** (no confirm) / **Accept** (→ tab).
2. **"Your tabs"** / "Create a tab or tap to view". Sort (only with tabs): **Most recent** (default), **Most expenses**, **Alphabetical** — not persisted. Card: name; "You're owed {amt}" (green) / "You owe {amt}" (red) / "Settled"; up to 3 avatars or 2 + "+N"; "No expenses yet" or "N expense(s) · {date}".
3. **"Settled (N)"** collapsed accordion: "All square, no activity in the last 7 days" (all zero balances, ≥1 expense, idle >7 days).

**Getting started** checklist (`components/onboarding/getting-started.tsx`, `lib/onboarding-checklist.ts`) sits on top for accounts created through onboarding v2: profile, start a tab or add a friend, get someone else in, first expense (or Splitwise import), plus install and notifications when this device supports them. Progress is derived from live data; it goes away when dismissed or complete.

Empty states: **"No tabs yet"** with **Create a tab** / **Add a friend** · "Everything's settled. Older tabs are under Settled below."

## 3. `/tabs/new`: Create tab
`app/(app)/tabs/new/page.tsx`, `app/(app)/tabs/create-tab-form.tsx`
- **"Create a tab"** / "Give your tab a name to get started". Fields: **Tab name** ("e.g. Trip to NYC"), **Currency** (default: your default currency, else USD). **Create tab** → `/tabs/{id}`. Members are added afterwards.

## 4. `/tabs/:tabId`: Tab detail
`app/(app)/tabs/[tabId]/page.tsx`

- Title: tab name, or **"Tab with {friend}"** for direct tabs. Back → `/tabs` (group) or `/friends` (direct). ⚙ → manage.
- **Action row:** **Members** (group tabs with another member), **Settle** (always).
- **Alone in a group tab:** "Add friends or invite members to this tab to start splitting expenses" + **Invite members** — the only contextual first-run nudge in the app.
- **Shared tabs** (direct only): group tabs shared with this friend, with your balance in each.
- **Balances:**
  - Direct: "{friend} owes you {amt}" + **Remind** / "You owe {friend} {amt}" / "Settled up".
  - Group: simplified debts; one line if one counterparty, else a summary ("You are owed / You owe / Settled up") plus "A owes B {amt}" rows (yours first). No Remind on group tabs.
  - Empty: "No balances yet".
- **Spending chart** (`components/tab-expenses-chart.tsx`): stacked bar (default) or donut, colored per payer; ranges This week … All time (default). Hidden with no expenses. Not persisted.
- **Expenses list:** "Expenses" / "All expenses and settlements in this tab". Search (server ILIKE, 300 ms debounce). Filter: All, I'm involved, I'm owed, I owe, Settlements. Merged expenses + settlements by their own date (`expenseDate` / `settlementDate`) desc, then `createdAt`, infinite scroll (20).
  - **Expense card** (`components/tab-expense-card.tsx`): description, "Deleted" chip, recurring icon, amount (+ original currency), "Paid by …", expense date, your share (group) or each split line (direct), reactions (`components/expense-reactions.tsx`: one emoji per user, picker, "Remove reaction").
  - **Settlement card** (`components/tab-settlement-card.tsx`): "A paid B", amount, date.
  - Empty: "No expenses or settlements yet" (+ filter/search variants). Error: "Something went wrong" + Retry.
- **Settle up dialog** (`settle-up-form.tsx`): "Settle up" / "Record a payment between tab members". Paid by (default you), Paid to (shows "(owed {amt})"), auto-fills payee + amount from the largest simplified debt, date, amount + currency with FX preview → **Record settlement**.
- **Remind dialog** (`components/payment-reminder-dialog.tsx`, direct tabs where the friend owes you): "Remind {friend}", six iOS-style notification previews (Gentle default, Friendly, Firm, Blunt, Urgent, Overkill) → **Send reminder**.

## 5. `/tabs/:tabId/manage`
`app/(app)/tabs/[tabId]/manage/page.tsx`
1. **Expense currency** (all tabs) — saves on change; any member can change it.
2. **Rename tab** (group only), max 100.
3. **Import from Splitwise** (group only): upload CSV → map each person column to a tab member, an existing placeholder, **Add as placeholder** (default when nobody matches) or **Skip**; rows that include a skipped person are errors, and rows keep their own currency → **Import preview** dialog (All / Duplicates / Errors filters, table, balance per person) → **Import N expenses** (custom splits, one `expenses_bulk_imported` push). Duplicates = same date, description, amount and currency.

No leave/delete/archive tab, no recurring rules list.

## 6. `/tabs/:tabId/members`
`app/(app)/tabs/[tabId]/members/page.tsx`, `placeholder-participants-card.tsx`
1. **Manage tab** shortcut.
2. **Members** — avatar, name, "Admin" chip for the owner, @username. **Remove** on everyone but you (any member can remove any member), with confirmation.
3. **Placeholder participants** (group): add by name (max 80), **Rename** (anyone), **Merge** (owner only; "This cannot be undone…" → pick member → **Merge permanently**).
4. **Invite members:** search by username (≥3 chars) → **Invite to tab** (they must accept); **Invite link** (`components/invite-share.tsx`: QR, **Share** via Web Share, **Copy**, **Reset**). On phones Share and Copy sit above the QR code, so they're visible without scrolling. Anyone can use the link until it expires or is reset; reset asks for confirmation and revokes every link of the tab.

## 7. Expense detail
`/tabs/:tabId/expenses/:expenseId` — `app/(app)/tabs/[tabId]/expenses/[expenseId]/page.tsx`
- Title = description. "Deleted" banner when soft-deleted. Link back to tab. Payer avatar, amount, expense date, original currency.
- **Edit** (dialog, `edit-expense-form.tsx`: payer, date, split-with grid, split mode, description, amount/currency), **Delete** (soft, restorable) / **Restore**.
- Reactions, split lines, **History** (created, recurring-rule link, field diffs, placeholder merges, delete/restore).
- `?edit=1` opens the edit dialog.

## 8. Settlement detail
`/tabs/:tabId/settlements/:settlementId`
- "{A} paid {B}", amount, date. **Edit** (payer ≠ payee), **Delete** (hard delete, no restore). **History**.

## 9. `/expense/new`: Log expense
`app/(app)/expense/new/page.tsx`, `app/(app)/components/log-expense-ai.tsx`, `log-expense-manual.tsx`, `app/(app)/tabs/[tabId]/add-expense-form.tsx`

- Segmented **✨ AI / 🧾 Manual**. Initial mode: localStorage → server `addExpensePreference` → **"ai"**, or **Manual** when you split with nobody yet (AI mode then shows a notice instead of failing after submit). Finishing always returns to `/tabs`.
- **AI mode:** 112px mic (Web Speech API, continuous, language from settings; disabled if unsupported), textarea "50 dinner with Sam yesterday, I had 20", **Continue** ("Reading..."). `?tabId=` is used when the text names no tab. The text is kept when a request fails or you go back.
  1. **Question** (`ai-question.tsx`), only if something is unclear: buttons such as "Which Sam do you mean?", or a field for a missing amount.
  2. **Check and add** (`ai-draft-review.tsx`): warnings, then the Manual form filled in. Several expenses are checked in turn ("1 of 3", **Skip**).
- **Manual mode step 1 — tab picker** (skipped with `?tabId=`): search, combined friends + group tabs. Empty: **"No tabs yet. Create a tab or add a friend first."** + **Create tab** / **Add friend**. Group tab with <2 participants: "Add another member or a placeholder so you can split expenses." + **Members and placeholders**.
- **Manual step 2 — form:** payer, date (relative labels), "Split with" grid (all selected; uneven splits show each share), "For" description, amount + currency dialog with FX preview, **Split** button (dialog with Equal / Shares / % / Custom), **Make recurring** (dialog: Monthly day / Every X days / Weekly days; start, optional end, repeat count — saved with the expense), **Add expense**.
- **Expense added dialog** (`components/expense-added-dialog.tsx`): "{amount} for {desc} to {tab}", per-person paid/owes, **Add another expense** / **Edit expense**.

## 10. `/expense/recurring/:ruleId`
`app/(app)/expense/recurring/[ruleId]/page.tsx`
- Reached only from an expense's History link or the `recurring_rule_needs_fix` push. Shows description, Status (Active / Paused / disabled "Paused (needs fix)"), "Posted N [/ max]. Next due: YYYY-MM-DD", **Save**, **Delete rule** (only before anything posted). Schedule/template not viewable or editable.

## 11. `/friends`
`app/(app)/friends/page.tsx`
1. **Friend requests:** Reject (confirm dialog) / Accept (→ new direct tab).
2. **Your friends** / "Tap to view split and add expenses". Sort Most recent / Most expenses / Alphabetical. Card: name, @username, "Owes you / You owe / Settled up", expense count, **Poke** (optimistic, "Poked!").

Empty: **"No friends yet. Use the add button above to add one."** No sent-requests list, no unfriend.

## 12. `/friends/addFriend`
- **Search by username** (≥3 chars) → **Send request** ("They must approve first").
- **Your link** (`components/invite-share.tsx`): QR, **Share**, **Copy**, **Reset**. Anyone who opens it is added without approval after tapping Add.

## 13. `/friends/add-by-qr`
Landing for scanned friend codes: "Adding friend…" → `addByToken` once → direct tab. Legacy `token` param redirects to `/invite`.

## 14. `/activity`
`app/(app)/activity/page.tsx` — "Activity" / "Recent expenses and settlements across your tabs". Infinite feed of expenses, settlements, and placeholder merges across all tabs. Empty: "No activity yet". Not shown: edits, reactions, invites, friend events, pokes.

## 15. `/me`: Profile and settings
`app/(app)/me/page.tsx`
1. **Profile:** DiceBear avatar (seeded by user id; no upload), name ✎, @username ✎ (live availability), email (read-only).
2. **Default currency** — "Used when creating new tabs. Existing tabs keep their own currency."
3. **Timezone** — suggested zone first (from request headers / IP lookup / device), then UTC, then A-Z. UTC until set.
4. **Voice input** (this device, localStorage): language (20 options), **Auto-start microphone**.
5. **Push notifications** (when VAPID configured): Enable / enabled + **Test friend request** / **Test tab invite** / **Re-enable push**. No disable, no per-type settings.
   **Connected apps** (MCP clients) is also on this page: `connected-apps-section.tsx`.
6. **Like Tab?** — Star on GitHub, donate.
7. **Add friends** — friend QR + Copy/Share (duplicate of `/friends/addFriend`).
8. **Bust cache** — clears query cache, IndexedDB, offline queue, Cache Storage, all localStorage, reloads.
9. Footer "Built {date}".

## 16. Preferences

| Preference | Stored in | Values | Set from |
| --- | --- | --- | --- |
| `addExpensePreference` | `user_preference` (+ localStorage mirror) | `ai` / `manual` | AI/Manual switch |
| `timezone` | `user.timezone` | IANA or null (UTC) | onboarding, `/me` |
| `defaultCurrency` | `user.defaultCurrency` | code or null (USD) | onboarding, `/me` |
| name / username | `user` | — | onboarding, `/me` |
| `onboarding` | `user_preference` | `{v, intent?, dismissedAt?}` | onboarding, checklist |
| Device setup asked | localStorage `tabit:deviceSetupSeen:<platform>` | — | onboarding (browser and installed app count separately) |
| Voice language, auto-start | localStorage `speech_recognition_settings` | — | `/me` |

List sorts, filters and chart settings are not persisted.

## 17. Push notifications
Copy and deep links: `apps/workers/src/push-delivery.ts`. Payloads: `packages/models/src/notification.ts`. Display: `src/sw.ts` (icon, vibration `[200,100,200]`, `renotify`; `requireInteraction` for friend_request, tab_invite, poke, payment_reminder; **Accept/Reject** actions on friend_request and tab_invite).

| Type | Title (example) | Deep link |
| --- | --- | --- |
| friend_request | "Friend request from {name}" | `/friends` |
| tab_invite | "{name} invited you to {tab}" | `/tabs` |
| friend_request_accepted | "{name} accepted your friend request", or "{name} added you as a friend" from a link | `/tabs/{friendTabId}` |
| tab_invite_accepted | "{name} joined {tab}" | `/tabs/{tabId}` |
| expense_added | "{name} paid {amt} for {desc} in {tab}" / body "You owe {x}" | expense detail |
| expense_updated / deleted / restored | "{name} edited/deleted/restored …" | expense detail |
| expenses_bulk_imported | "{name} imported N expenses to {tab}" | `/tabs/{tabId}` |
| poke | "{name} poked you" / "Poke them back!" | `/friends` |
| payment_reminder | tone-specific | `/tabs/{friendTabId}` |
| expense_reaction | "{name} reacted {emoji} to {desc}" | expense detail |
| recurring_rule_needs_fix | "Recurring rule needs attention: {tab}" | `/expense/recurring/{ruleId}` |
| placeholder_merged | `{name} merged "{ph}" with you in {tab}` | `/tabs/{tabId}` |
| settlement_changed | "Payment recorded/edited/removed: {payer} paid {payee} {amt}" | `/tabs/{tabId}` |

Push is sent on every notification even when the app is open; there is no notification inbox.

Tapping one opens the deep link in the running app without reloading it. With something unfinished on screen it asks first: **"Open the notification?"** → **Stay here** / **Discard and open**. On iOS 18.4+ the system opens the link itself (declarative web push), which reloads the app; unsaved forms are kept.

A browser's push endpoint belongs to one account: whoever signed in there last. Logging out removes it.
