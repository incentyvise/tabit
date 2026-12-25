# UI refresh (December 2026)

Goal: rebuild the PWA's screens to match the iPhone mockup, without losing any
feature that exists today.

Design reference: [`mockups/ui-refresh/concept-ab-mix-iphone.html`](mockups/ui-refresh/concept-ab-mix-iphone.html).
Open it in a browser. `#home`, `#tab` and so on open one screen. Screen ids in
this plan are those ids. "iPhone notes" in that file explains the iOS limits.

## Rules

- The palette stays. New colours are only added (see Tokens).
- Every feature in [`product/pwa-screens.md`](product/pwa-screens.md) stays
  reachable. That file is updated in the last phase.
- Old URLs keep working. Push notifications, emails and saved links use them.
- The mockup's people and numbers are examples. Nothing from it is hard-coded.

## Decisions

| Topic | Decision |
| --- | --- |
| Home URL | Home stays at `/tabs`. `/friends` redirects there, because push notifications link to it. |
| Per-person totals | `tabs.list` returns `debts` per tab: the simplified payments that involve you. The app adds them up per person with the friend tabs. No extra request, and it works offline. |
| What a total means | Panels are net per person over all tabs, each person once. The list below is per tab, so its sections show no totals. |
| Several currencies | One currency in use: shown as is. More than one: converted to your default currency with today's rates and marked "about". If a rate is missing, that currency gets its own line instead of a wrong total. |
| People without an account | Counted as a person per tab. They can't be matched across tabs. |
| Pages and sheets | Choices without typing open in a bottom sheet. Anything with a text field is a page, or a full-height sheet inside a form so the draft stays. |
| Sheets and back | Each open sheet is a history entry (`location.state.sheets`), so back or an iPhone edge swipe closes only the sheet. Navigating from a sheet replaces that entry. |
| Bottom bars | In the page layout, not `position: fixed`. The shell height follows `visualViewport` while the keyboard is open. |
| Voice | No mic in the installed iPhone app, where WebKit doesn't support it. The keyboard's own mic is explained instead. Elsewhere voice stays. |
| Haptics | Android keeps vibration. iOS 26.5 blocked the trick we used, so results are always visible too. |

## Tokens and fonts

Added to `src/globals.css`: `panel` #4c57b8, `positive-text` #4cb782,
`positive-strong` #2f8259, `positive-panel` #17362a / label #a9e3c6,
`negative-text` #f0924a, `negative-panel` #3a2152 (was a brown, #3a2617) / label #ffcfa8, `soft`
#b4bcd0, `quiet` #262b40 / text #d4daf0, `sheet` #141619, `field` #0e1012,
`danger-panel` #3b1d1f, `danger-strong` #c23d3d. Muted text goes from #8a8f98 to
#9297a1 for contrast on cards.

Fonts, self-hosted through Fontsource: Figtree for text, Gabarito for headings
and amounts. Inter is removed.

## Phases

Each phase ends with a commit and the tests for what it changed.

### 1. Foundation

- Tokens, fonts, button / input / switch / dialog restyle (44px minimum targets).
- `Screen` (header, scrolling body, footer), `ScreenHeader`, `Panel`, `Row`,
  `Segmented`, `Chips`, `Faces`, `NumberPad`, `EmptyState`.
- `Sheet` + `useSheet`: bottom and full-height variants, history entries.
- Shell: banner, page, bottom bar in a flex column. Bottom bar (Home, Activity,
  You, Add) only on those three pages. Other pages own their header and footer.
- `use-viewport-height`: `--app-height` from `visualViewport`.
- Red count on Home (friend requests + tab invites), red dot on You.

### 2. Home

`home, homemany, people, requests, sort, new, paste, first, activity`

- Data: `debts` on `tabs.list`, `fx.rates`, `lib/home-balances.ts` (tested).
- Both panels, up to 4 faces sized by amount. Five or more people on a side:
  three faces and "+N, More". The Everyone sheet opens on that side with
  "6 owe you" / "You owe 5".
- One list, four sort orders (remembered), settled tabs folded.
- Requests sheet with accept and decline for both kinds.
- New page: a group, one friend, or a pasted invite link.
- First day: getting-started card and two buttons.

### 3. Tab and friend

`tab, balances, spending, search, person, priya, flat, balances2, balances3, alone, error`

- Conversation: yours right, theirs left, oldest first, opens at the newest,
  older ones load when scrolling up. Payments and reactions in the flow.
- Balances sheet; `/tabs/:id/spending`; `/tabs/:id/search` with five filters.
- Friend tab: coloured header, Poke, Remind, shared tabs.

### 4. Add an expense

`say, question, draft, draft2, form, split, splitkb, currency, repeat, picker, picker2, date, added, offadd, kept`

- Write / Form switch, opens on the last one used.
- Form with number pad, face toggles, chips for payer, date, split, repeat.
- Split in four ways with "left to assign" above Done.
- Draft restore and offline message stay.

### 5. Settle up and details

`settle, settleowe, record, recordmaya, editpay, remind, expense, edit, more, deleted, settlement, rule`

- Suggested payments, Poke, Mark as paid. Record and edit payment share a page.
- Expense page with reactions, split, history as messages, delete in the menu.

### 6. Members, invites, import

`friend, members, placeholder, invite, manage, import, match, preview`

- Sub-pages of Manage: members, invite, import, one per person without account.

### 7. You

`you, profile2, region, voice, push, pushoff, apps`

- Sub-pages under `/me`. Log out and clear saved data ask first.

### 8. Getting in

`welcome, email, code, landing, haveapp, profile, what, who, install, install2, inapp, opened, notify, expired`

- Email and step are kept while waiting for the code. Paste button.
- Invite page offers "I have Tab on my Home Screen".
- `apple-mobile-web-app-capable` so iOS shows the startup images.

### 9. States

`offline, reconnect, leave`

- Offline and reconnecting bars, "Try now".
- Opening a notification keeps the draft and offers it back.

### 10. Finish

- Update `product/pwa-screens.md`.
- Remove unused components.
- `pnpm check`, `lint`, `test`, `build`, `build:web`, one after the other.

## Needs a real iPhone

Chrome and the simulator don't show these: speech, the keyboard on Write it and
Split, the bottom edge, swiping back on a sheet, an invite link with the app
installed.
