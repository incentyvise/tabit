# PWA screen reference

Screen-by-screen reference for `apps/pwa`, read from source (updated for the UI refresh, December 2026). Quoted UI copy is exact. Paths are relative to `apps/pwa` unless noted. Design and reasoning: [../ui-refresh-plan.md](../ui-refresh-plan.md). Known problems: [gaps.md](gaps.md).

## Contents

0. [App shell and global behavior](#0-app-shell-and-global-behavior)
1. [Welcome, sign-in, invite, onboarding](#1-welcome-sign-in-invite-onboarding)
2. [Tabs](#2-tabs-tabs)
3. [Start something new](#3-start-something-new)
4. [A tab](#4-a-tab)
5. [Settling up](#5-settling-up)
6. [Expense and payment](#6-expense-and-payment)
7. [Members, invite, manage, import](#7-members-invite-manage-import)
8. [Add an expense](#8-add-an-expense)
9. [Activity](#9-activity) · [You](#10-you)
10. [Push notifications](#11-push-notifications)

---

## 0. App shell and global behavior

### Routing and gating
- TanStack Router file routes in `src/routes/`. Page components live in `app/`.
- Everything except `/welcome`, `/login`, `/signup`, `/invite`, `/oauth/*` sits under `/_authenticated` (`src/routes/_authenticated.tsx`):
  - Signed out → `/login?callbackURL=<path+query>`. Exception: opening `/` on a device that has never signed in → `/welcome`.
  - `needsProfileSetup(user)` (`lib/profile.ts`: empty name **or** username) → `/onboarding?returnTo=…`.
  - Session loading → `LoadingScreen` (centered app icon, its logo as big as on the splash screen).
  - Server can't be reached while opening, on a device that has signed in before → stays on `LoadingScreen` and keeps asking (`lib/session-check.ts`); after 3 failures, "We can't reach Tab" with Try again. Only an answer without a user, or a 401, sends them to `/login`.
  - Starts the realtime stream (`lib/use-notifications.ts`), app badge (`lib/use-app-badge.ts`), periodic sync (`lib/use-periodic-sync.ts`); `ensureCacheOwner` wipes the cache if a different user signs in; `syncPush` re-registers this device for push if permission was given; requests persistent storage.
- `/` → `/tabs`. `/friends` → `/activity?requests` (Activity, with waiting requests at the top). Unknown routes → `app/not-found.tsx` (checks for a newer build first, else "404 / Page not found / Go home").
- Route loaders prefetch without blocking (`src/lib/route-loaders.ts`); links preload on intent. View Transitions cross-fade (off under reduced motion). Scroll restored on back/forward.

### Root wrappers (`src/routes/__root.tsx`, `src/providers.tsx`)
- Dark mode only: `class="dark"` on `<html>` in `index.html`, one set of colours in `src/globals.css`.
- React Query cache persisted to IndexedDB for 7 days (`src/lib/query-client.ts`, `src/lib/persister.ts`); invite tokens are never persisted. `staleTime` 5 min, refetch on focus, no retry on 4xx.
- Every write through `lib/api.ts` `mutate()` reports a change kind (`tab`, `reaction`, `tabList`, `membership`, `recurringRule`, `preferences`, `profile`) and invalidates matching queries (`src/lib/cache-sync.ts`).
- A 15 ms vibration on taps, Android only (`lib/vibrate.ts`). iPhones offer websites no haptics, so nothing depends on it.
- `LeaveForNotificationDialog`, Sonner `Toaster`, `registerOfflineSyncListeners()`.

### Layout
- `components/screen.tsx`: every page is a `Screen`: header, scrolling body, footer. Footers and the bottom bar take part in the layout instead of floating over it, so they stay right with the iPhone keyboard open and on iOS versions with fixed-position bugs.
- **Bottom bar** (`app/(app)/components/bottom-navbar.tsx`), only on Tabs, Activity, Search and You: **Tabs · Activity · [+] · Search · You**. Hidden while the keyboard is open. Every other page has its own footer.

| Item | Badge | Meaning |
| --- | --- | --- |
| Activity | red count (max "9+") | friend requests + tab invites waiting for a reply |
| Tabs | yellow dot | a big new feature this account hasn't seen |
| You | red dot | push needs re-enabling (automatic repair failed) |

- **Keyboard** (`lib/open-keyboard.ts`): a button that leads to typing opens the keyboard too. iPhones only allow that during the tap itself, so a stand-in field takes the focus and hands it to the real one. Links do it by themselves for the pages in `startsWithTyping`; buttons that change a step call `openKeyboard()`, and the field uses `useTypingField()`. Not for lists you can pick from (currency, time zone, tab), pasting a link, or the form's own number keys.
- **Sheets** (`components/sheet.tsx`): menus, pickers and short tasks open from the bottom. Each has a history entry, so the back gesture closes the sheet and not the page.
- **Confirmations** (`ConfirmDialog`) for anything that can't be undone.
- Colours: blue panels carry identity, green is owed to you, amber is what you owe, red is only for errors and deleting. Direction is always in words too ("owes you", "you owe").
- Buttons that can't work yet stay tappable and say what's missing, instead of being greyed out.

### Offline, updates, realtime
- **Connection bar** (`app/(app)/components/connection-bar.tsx`): one line at the top saying the app is offline and showing saved data, or is reconnecting. The add-expense form also says so, and keeps what was typed. Failed navigations fall back to `public/offline.html`.
- **Update** (`src/lib/sw-update.ts`, `lib/update-guard.ts`): silent, no UI. A new build downloads in the background and is applied with a reload right after opening or resuming (first 5 s, if untouched), when the app goes to the background, or on a screen change (unless a toast is showing). Never while a save is running, a dialog or file picker is open, or something typed is unsaved. Checks on focus, `pageshow`, visibility, reconnect, route change (≤1/min), every 30 min. Chunk-load failures trigger update/reload (≤1 per 30 s).
- **Realtime** (`src/lib/realtime-manager.ts`): oRPC event stream `realtime.subscribe` (SSE), unlimited reconnects (1-30 s with jitter; immediately on `online` or when the page becomes visible), stops on `UNAUTHORIZED`. Each event invalidates only affected queries (`src/lib/invalidate-notification.ts`); full refetch after reconnect and on `resync`. No in-app toasts for events. On `push_resubscription_required` the affected device subscribes again by itself; only if that fails: "Push notifications need to be re-enabled" + **Settings**.
- **Unsaved forms** (`lib/form-drafts.ts`): a new expense, written text and a payment are kept on this device for 24 h in case the page dies or a notification is opened. Reopening the form fills it in. After following a notification, a bar offers the way back: "Dinner, €86.00 · not added yet" + **Continue** / ✕ (`unfinished-bar.tsx`). Leaving the form inside the app discards it.
- **Optimistic updates:** only Poke: every tap counts at once, and quick taps go out together after a short pause. Everything else waits for the server.
- **Offline queue** (`lib/offline-queue.ts`, `lib/offline-sync.ts`, `src/sw.ts`): only the Accept/Reject buttons on push notifications. Queued in IndexedDB, replayed on launch, on resume, on reconnect or by background sync; given up after 3 server errors (being offline or signed out doesn't count). Expenses/settlements are not queued.
- **App badge:** pending friend requests + tab invites (each excluded while you're on its page).
- **Periodic sync:** `check-notifications` every ≥12 h (Chromium installed apps); calls `notifications.listMissed` and shows local notifications for missed requests/invites.

---

## 1. Welcome, sign-in, invite, onboarding

Design and reasoning: [../onboarding/proposal.md](../onboarding/proposal.md). Shared layout: `components/app-frame.tsx` and `components/onboarding/flow-shell.tsx`.

### `/welcome` (`app/welcome/page.tsx`)
First screen for someone signed out on a device that has never signed in.

### `/login`, `/signup` (`app/auth/auth-form.tsx`)
The same form: an unknown email creates an account, a known one signs in.
1. **Email.**
2. **Code:** six boxes, one real input (`autocomplete="one-time-code"`), submits itself on the sixth digit. **Paste code**, and resend after 30 s.
- The email and where to go afterwards are kept for 5 minutes (`lib/sign-in-progress.ts`), because iOS may close the app while someone looks up the code.
- `callbackURL` is kept throughout. A signed OAuth query (connecting an AI app) changes the copy and returns to the consent screen (`app/oauth/consent/page.tsx`).
- OTPs expire in 5 min.

### `/invite` (`app/invite/page.tsx`)
`?type=tab&token=…` or `?user=…&qr=…` (friend). Works signed out. Shows who sent it and what it's for; nothing happens until the person taps.
- Signed out: the tap is remembered (`lib/pending-invite.ts`), then sign-up, profile, and the join happens on its own.
- iPhone, signed out: links always open in Safari, never in the installed app, so people who have the app can copy the link and paste it under **I have a link** in the app.
- Expired or reset link, and your own link, say so.

### `/onboarding` (`app/(app)/onboarding/page.tsx`)
1. **Profile** (required): **Add a photo** (optional), name, username suggested from the name and checked live, detected currency and time zone.
2. **Invited:** joins the tab or friend, then step 5.
3. **Not invited:** what are you splitting first: trip, home, one friend, moving from Splitwise, or just exploring.
4. **First tab**, then who's in (link and QR, username search, add by name). Skippable.
5. **This device:** install (phones), then notifications where supported. Skippable, asked once per device.

`?step=install` and `?step=notifications` open one step from the checklist; `?step=device` runs whatever this device hasn't been asked yet.

| Device | Install step | Notifications step |
| --- | --- | --- |
| iPhone/iPad browser | Illustrated Add to Home Screen steps | On first launch of the installed app |
| Android browser | **Install Tab** (native prompt), or menu steps | Yes |
| In-app browser (Instagram, Gmail, …) | Copy the link and open it in a real browser | No |
| Computer | Not in the flow; in the checklist if the browser offers it | Yes |
| Installed app | No | Yes |

---

## 2. Tabs (`/tabs`)
`app/(app)/home/page.tsx`, `lib/home-balances.ts`

Friends and groups in one list.
1. **Balance panels** (`balance-panels.tsx`): what you're owed and by whom (green), and what you owe and to whom (amber), one above the other. Added up per person over all shared tabs and converted to your currency. More people than fit become "+3", which opens **Everyone** (`everyone-sheet.tsx`): "6 owe you" / "You owe 5".
2. **What’s new** card (`components/whats-new.tsx`), yellow: "New: profile pictures". Shown for the change an admin announced last (`announcement` in `preferences.get`) until it's opened or closed, once per account; never to someone who joined after it. Opens a sheet with that day's changes.
3. **Getting started** checklist (`components/onboarding/getting-started.tsx`) for new accounts.
4. **List**: owed to you, what you owe, even. Sort (remembered on this device): **Who owes whom** (default), **Most recent**, **Most expenses**, **A to Z**.
5. **Settled**: collapsed; all zero balances, at least one expense, idle for more than 7 days.
6. **Archived**: collapsed; put away by any member, for everyone. Left out of the tab picker unless searched for.

When the per-person total and the list disagree (tabs that cancel each other out), a line says so. With nothing yet, the page shows first steps instead, and a line to Activity if an invite or request is waiting.

## 3. Start something new
`/tabs/new` (`app/(app)/tabs/new/page.tsx`), from the top right of Tabs:
- **A group**: name and currency → invite.
- **One friend**: username search, they approve first. `/friends/addFriend` is the same search with your own code, link, **Share**, **Copy** and **Reset**.
- **I have a link**: paste an invite link, see what it is, join. Needed on iPhone, where links don't open the installed app.

`/friends/add-by-qr` is the landing for scanned friend codes.

## 4. A tab
`/tabs/:tabId` (`app/(app)/tabs/[tabId]/page.tsx`)

A conversation: expenses are messages, yours on the right, newest at the bottom, days in between, older ones load on scrolling up. Payments are a strip in the middle. Reactions sit under each expense; tap to add or see who.
- **Group header**: name, people, manage; your balance, which opens **Balances** (`balances-sheet.tsx`): the simplified debts, yours first.
- **Friend header** (`friend-panel.tsx`): what's owed between you over all shared tabs, with a breakdown per tab. **Settle up**, **Remind** (when they owe you in this tab). Tap their face to poke them.
- **Quick links**: **Spending**, **Search**.
- **Bottom**: write an expense ("50 dinner…") or open the form.
- **Alone**: invite people or add someone by name.

`/tabs/:tabId/search`: words plus All, I’m involved, I’m owed, I owe, Payments.
`/tabs/:tabId/spending`: group spent and your share, by period: a chart over time, then what each person paid and their share.

**Remind** (`remind-sheet.tsx`): six tones from gentle to overkill, with a preview of the notification.

## 5. Settling up
- **Settle up sheet** (groups, `settle-sheet.tsx`): the payments that clear the tab, already worked out. **I’ve paid** / **Mark as paid** records it at once, with **Undo**. **Remind** (when they owe you) or **Other amount** next to it. Payments between the others are listed separately.
- **Record a payment** (`/tabs/:tabId/settle/record`, `payment-form.tsx`): who paid whom, amount on the app's own number pad, currency with conversion preview, date.

## 6. Expense and payment
- `/tabs/:tabId/expenses/:expenseId`: amount, original currency, everyone's share, reactions, history (created, edits, merges, deletes). Menu: **Edit**, **View repeat schedule**, **Delete expense** (restorable; a deleted one shows **Restore**). Editing is its own page, `…/edit`; old `?edit=1` links go there.
- `/tabs/:tabId/settlements/:settlementId`: the payment and its history, edit, delete (permanent, asks first).
- `/expense/recurring/:ruleId`: amount, schedule, next date, times added, **Active** switch (only for the person who set it up), delete before anything was added. Says so when it paused because someone left.

## 7. Members, invite, manage, import
- `/tabs/:tabId/members`: people with an account (**Remove**, asks first), people without one, and adding someone by name.
- `/tabs/:tabId/people/:participantId`: someone without an account: rename, or merge into the member they joined as (owner only, permanent).
- `/tabs/:tabId/invite`: link, QR, username search.
- `/tabs/:tabId/manage`: name, members, currency (amounts aren't converted; asks first), import, **Download as a spreadsheet**. Groups also get **Archive tab** / **Unarchive tab**, for any member: only when everyone is settled up, and any new, changed or deleted expense or payment brings the tab back.
- `/tabs/:tabId/import` (groups): Splitwise CSV → match people → check rows and duplicates → add.

## 8. Add an expense
`/expense/new` (`app/(app)/expense/new/page.tsx`). `?tabId=` picks the tab, `?mode=write|form` how to start. The last mode is remembered.
- **Write** (`write-expense.tsx`): type or speak "50 dinner with Sam yesterday". The microphone button is left out where the browser can't do it (the installed iPhone app); the keyboard's own microphone works there. Unclear text gets one question (`question.tsx`), then every expense is checked before it's added (`draft-review.tsx`).
- **Form** (`add-expense-form.tsx`, `expense-fields.tsx`): amount on the app's number pad, what for, who paid, date, split, currency with conversion preview, repeat. The split sheet has Equal, Shares, Percent and Exact, with faces to leave people out.
- Moving between modes or tabs keeps what was typed.
- **Added** (`added-screen.tsx`): what everyone owes, add another, edit. **Done** goes to the tab and marks the new expense.
- Nobody to split with: start a group or add a friend first.

## 9. Activity
`/activity` (`app/(app)/activity/page.tsx`): expenses, payments and merges across all tabs, by day. Not shown: edits, reactions, pokes.

**Waiting for your reply** (`requests.tsx`) is at the top: friend requests and tab invites, each with **Accept** / **Join tab** and **Decline** (asks first for friend requests). More than four show the first three and **Show all**.

### Search (`/search`, `app/(app)/search/page.tsx`)
**Search** in the bottom bar opens it with the keyboard up. Every word has to match; accents and capitals don't matter in names and settings.
- Before typing: recent tabs, and every setting and shortcut.
- On the device, with each letter: friends (name, username), tabs, waiting requests, settings and shortcuts (`shortcuts.ts`, with other words for them, such as "export"). **Clear saved data** and **Log out** still ask first.
- From the server, after a pause (`search.directory`, `search.entries`): people in group tabs, repeating expenses, and expenses and payments in all tabs by description, amount, currency, person or tab ("lisbon taxi", "64"), newest first, deleted ones included. Not while offline.
- Going back from a result shows the same results; the text isn't stored or put in the URL.

## 10. You
`/me` (`app/(app)/me/page.tsx`): name, username and **My friend code**, then:

| Page | What |
| --- | --- |
| `/me/profile` | profile picture (moved and zoomed inside a circle first, then saved right away), name, username (checked live), email with **Change** |
| `/me/email` | change your email: the new address, a code from the current one, then a code from the new one. Where someone was is kept for 5 minutes, like sign-in |
| `/me/region` | currency for new tabs, time zone |
| `/me/voice` | language, start listening right away (this device) |
| `/me/notifications` | on/off state and how to fix it, what you hear about, a switch for new features (on by default, kept with the account), send yourself a test |
| `/me/apps` | connected AI apps |
| `/me/whats-new` | every change so far, also offline; opening it clears the card and the dots |

Also: **Download my data**, **Clear saved data** and **Log out** (both ask first and say what is lost), GitHub, donate, build time.

### Preferences

| Preference | Stored in | Values |
| --- | --- | --- |
| `addExpensePreference` | `user_preference` + localStorage | `ai` (Write) / `manual` (Form) |
| `timezone` | `user.timezone` | IANA or null (UTC) |
| `defaultCurrency` | `user.defaultCurrency` | code or null (USD) |
| `onboarding` | `user_preference` | `{v, intent?, dismissedAt?}` |
| Tabs sort | localStorage `tabit:homeSort` | `owing` / `recent` / `expenses` / `name` |
| Device setup asked | localStorage `tabit:deviceSetupSeen:<platform>` | — |
| Voice language, auto-start | localStorage `speech_recognition_settings` | — |

## 11. Push notifications
Copy and deep links: `apps/api/src/background/push-delivery.ts`. Payloads: `packages/models/src/notification.ts`. Display: `src/sw.ts` (icon, vibration `[200,100,200]`, `renotify`; `requireInteraction` for friend_request, tab_invite, poke, payment_reminder; **Accept/Reject** actions on friend_request and tab_invite).

| Type | Title (example) | Deep link |
| --- | --- | --- |
| friend_request | "Friend request from {name}" | `/friends` (redirects to Activity with the requests at the top) |
| tab_invite | "{name} invited you to {tab}" | `/tabs` |
| friend_request_accepted | "{name} accepted your friend request", or "{name} added you as a friend" from a link | `/tabs/{friendTabId}` |
| tab_invite_accepted | "{name} joined {tab}" | `/tabs/{tabId}` |
| expense_added | "{name} paid {amt} for {desc} in {tab}" / body "You owe {x}" | expense detail |
| expense_updated / deleted / restored | "{name} edited/deleted/restored …" | expense detail |
| expenses_bulk_imported | "{name} imported N expenses to {tab}" | `/tabs/{tabId}` |
| poke | "{name} poked you 7 times" / "Poke them back!"; one per friend that counts up where the browser allows it, with a **Poke back** action | `/tabs/{friendTabId}`, or `/friends/{userId}` for someone who isn't a friend |
| payment_reminder | tone-specific; names the group when it's about one | `/tabs/{groupTabId}`, else `/tabs/{friendTabId}` |
| expense_reaction | "{name} reacted {emoji} to {desc}" | expense detail |
| recurring_rule_needs_fix | "Recurring rule needs attention: {tab}" | `/expense/recurring/{ruleId}` |
| placeholder_merged | `{name} merged "{ph}" with you in {tab}` | `/tabs/{tabId}` |
| new_feature | "New in Tab: {feature}", the sentence an admin wrote | `/me/whats-new?change={id}`; a build without that change gets the newest one first ("Getting the latest version") |
| settlement_changed | "Payment recorded/edited/removed: {payer} paid {payee} {amt}" | `/tabs/{tabId}` |

Push is sent on every notification even when the app is open; there is no notification inbox.

Tapping one opens the deep link in the running app without reloading it. An unfinished new expense, text or payment is kept and offered back by the "not added yet" bar. Only when something that isn't kept would be lost (an edit, a rename) does the app ask first (`components/leave-for-notification-dialog.tsx`). On iOS 18.4+ the system opens the link itself (declarative web push), which reloads the app; kept forms survive that too.

A browser's push endpoint belongs to one account: whoever signed in there last. Logging out removes it.
