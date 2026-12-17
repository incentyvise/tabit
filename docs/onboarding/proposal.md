# Onboarding (v2)

Status: **built** (December 2026). The sections below are the design; this section records the decisions and where the build differs. Screen-level reference: [pwa-screens.md](../product/pwa-screens.md#1-welcome-sign-in-invite-onboarding).

## Decisions

1. **Invite links are reusable, with a reset.** 30-day expiry. Resetting a tab's link, or removing a member, revokes every link of that tab.
2. **Analytics: Rybbit**, sent by the app itself without loading Rybbit's script, because the script would send invite tokens in URLs. See [backend.md](../product/backend.md#15-analytics-and-observability).
3. **On iPhone, an app added to the Home Screen after signing in keeps the login** (confirmed by the product owner), so install is offered after signup.
4. **"What are you splitting first?" stays.**

## Where the build differs

- Computers skip the install step; it's in the checklist when the browser offers it.
- The device step is remembered separately for the browser and the installed app, so the installed app asks for notifications on its first launch.
- `/login` and `/signup` both still exist (OAuth sign-in and old links use them) but show the same form.
- Invited people who are already signed in still tap **Join**; links never join by themselves.
- The legacy `/friends/add-by-qr` route still adds the friend automatically.

## Not verified yet

Real iPhone and Android devices, real push delivery, the native Android/desktop install prompt, and a live Rybbit server.

---

Background: [docs/product](../product/README.md), especially [gaps.md](../product/gaps.md).

## Goal

Get a new person from "clicked a link" to **one shared expense with one other real person** as fast as possible, on any device, and leave them with the app installed and notifications on where the platform allows it.

Activation metric: *signed up → in a tab with ≥2 people → ≥1 expense within 24 h.* (The admin funnel already tracks joinedTab and firstExpense from tables.)

## What existed before v2

`/login` or `/signup` (email OTP) → `/onboarding` step 1 (name + username, required) → step 2 (install instructions + notifications, skippable) → `/tabs`, which is an empty dashed box. Invite links route through signup and onboarding, then join.

Main problems: no explanation of tabs vs friends, no prompt to bring anyone in, currency/timezone silently default to USD/UTC, AI is the default logging mode even with nothing to log into, and **invite links are single-use**, which breaks the most common way people bring a group in (paste a link in the group chat).

## Principles

1. **Required: only what we can't work without.** Email, code, name, username. Everything else is skippable and resumable.
2. **Detect, then confirm.** Currency and timezone come from the device (`Intl`) and request headers; show them as a one-line "looks right?" row, not a form.
3. **Context beats tutorial.** Invited users see who invited them and the tab before signing up, and land inside that tab. Organic users pick what they're splitting and create it in the flow.
4. **Platform-aware, not platform-specific.** One flow, with a single "Get the app" step that adapts to iOS Safari, Android Chrome, desktop, in-app browsers, and already-installed.
5. **Ask for push at the moment it makes sense,** with a preview of a real notification, and only where the browser can actually deliver it (on iPhone that means the installed app).
6. **Finish in the product.** The flow ends in a real tab with a "Getting started" checklist that carries over anything skipped, across devices.

## The flow

```mermaid
flowchart TD
  A[Landing / link / QR] --> B{Entry}
  B -->|organic| W[Welcome]
  B -->|tab invite| WI["Invite preview<br/>Priya invited you to Goa Trip"]
  B -->|friend link| WF["Friend preview<br/>@priya wants to split with you"]
  W --> E[Email]
  WI --> E
  WF --> E
  E --> C[6-digit code]
  C -->|existing user| D{This device set up?}
  C -->|new user| P[Profile: name, username, currency + timezone]
  P -->|invited| J[Auto-join tab / add friend]
  P -->|organic| I["What are you splitting first?"]
  I -->|group| T[Name the tab]
  I -->|one friend| L[Share your friend link]
  I -->|from Splitwise| T
  I -->|just exploring| D
  T --> M["Who's in? Share link · username · add by name"]
  M --> D
  L --> D
  J --> D
  D -->|not installed, installable| G[Get the app]
  D -->|installed or desktop| N
  G --> N[Turn on notifications]
  N --> H[Home: tab + Getting started checklist]
```

### Steps

| # | Screen | Shown to | Required | Notes |
| --- | --- | --- | --- | --- |
| 0 | **Welcome** | signed-out, organic | — | One screen: name, one-line promise, "Get started", "I have an account". Both go to step 1; login and signup merge into one "Continue with email". |
| 0b | **Invite preview** | tab/friend link, signed-out | — | Uses public `tabInvites.getByToken` (extend with member count + avatars). Friend links need a new public `friends.previewToken`. CTA "Join Goa Trip". |
| 1 | **Email** | everyone signed-out | yes | Neutral copy ("We'll send a code. New here? We'll create your account."). Doesn't reveal whether the email exists. |
| 2 | **Code** | everyone | yes | Existing: numeric, `one-time-code` autofill. Add resend with 30 s cooldown and auto-submit on 6 digits. |
| 3 | **Profile** | new users | name + username | Username suggested from the name and checked live (`priya` → `priya_k`). Avatar preview ("this is how friends see you"). A collapsed row shows detected **currency + timezone** with "Change". Saves `profile.update({name, defaultCurrency, timezone})` + `username.update`. |
| 4 | **What are you splitting first?** | new organic users | skippable | Cards: Trip or event · Home or flatmates · One friend · Moving from Splitwise. "Just exploring" skips. Stored as onboarding intent. |
| 5a | **Name your tab** | group intents | skippable | Prefilled from the card ("Trip", "Flat"), currency prefilled. Creates the tab. |
| 5b | **Who's in?** | after 5a | skippable | Share invite link (primary on mobile: Web Share; on desktop: big QR "scan with your phone" + copy). Username search. **Add by name** creates placeholders so they can log an expense immediately. |
| 5c | **Your friend link** | "One friend" intent | skippable | Same share UI with the friend link. |
| 5d | **Splitwise import** | Splitwise intent | skippable | After 5a: link to the existing import on the tab's Manage page, with the export how-to inline. |
| 6 | **Get the app** | per device, when installable and not installed | skippable | See platform matrix. |
| 7 | **Turn on notifications** | per device, when push is possible | skippable | Soft ask first with a realistic preview ("Priya paid ₹2,400 for Dinner · You owe ₹600"), then the browser prompt. |
| 8 | **Home** | everyone | — | Lands in the created/joined tab (or `/tabs`). "Getting started" checklist card until done or dismissed. |

Invited users skip 4-5: after the profile they are joined to the tab (accept is implied by "Join") and land in it with a short "You're in" banner showing what has been spent so far.

Returning users signing in on a new device skip 3-5 and see only 6-7 if that device isn't set up.

### Platform matrix for step 6 and 7

| Context | Detect | Step 6 "Get the app" | Step 7 notifications |
| --- | --- | --- | --- |
| iPhone/iPad Safari | iOS UA (incl. iPadOS "Macintosh" + touch), not standalone | Illustrated steps: Share (iOS 26: **⋯ → Share**) → Add to Home Screen → Add. Explain that notifications on iPhone only work from the Home Screen app. | Skipped here; shown on first launch of the installed app. |
| iOS installed (standalone) | `navigator.standalone` | Skipped | Soft ask → `Notification.requestPermission()` (must be from a tap). |
| In-app browser (Instagram, Gmail, LinkedIn, Facebook, etc.) | UA tokens (`FBAN`, `Instagram`, `LinkedInApp`, `GSA`, …) | "Open in Safari/Chrome to install": copy-link button and instructions. Never blocks signup. | Skipped. |
| Android Chrome / Edge / Samsung | `beforeinstallprompt` | One **Install** button (native prompt). Fallback: menu → Install app. | Soft ask, works in browser and installed. |
| Desktop Chrome / Edge | `beforeinstallprompt` | Optional and small: "Install Tab on this computer". Default action continues. | Soft ask, works in browser. |
| Desktop Safari / Firefox | no prompt | Skipped (Safari 17+ "Add to Dock" mentioned as a tip). | Soft ask (Safari 16+ and Firefox support web push). |

## Layouts

- **Mobile (<768 px):** full-screen steps, progress dots at top, back arrow, primary button pinned to the bottom above the safe area (thumb reach; the viewport uses `interactive-widget=resizes-content`, so it rides above the keyboard). One question per screen.
- **Desktop (≥768 px):** two-column card: left panel shows a live preview that fills in as they type (their avatar and name on a tab card, the tab they are creating, the notification preview); right panel holds the form. QR codes are large so a phone can scan them.
- Dark theme by default, matching the app.

## Getting started checklist

A card at the top of `/tabs` (and on the tab page while it has <2 people):

- ✓ Create your profile
- ✓ Start a tab (or join one)
- ◻ Invite someone — opens the share sheet
- ◻ Log your first expense — opens `/expense/new?tabId=…`
- ◻ Get the app (this device) — reopens step 6
- ◻ Turn on notifications (this device) — reopens step 7

Account-level items are stored server-side; device items are derived live (standalone, push subscription). The card hides itself when everything is done and can be dismissed.

## Supporting changes (needed for the flow to work)

1. **Multi-use invite links.** Keep the 30-day expiry but stop deleting tokens on join; add "Reset link" for revocation. Highest-impact fix.
2. **Notify on link/QR joins** (`tab_invite_accepted`, and `friend_request_accepted` with `viaLink`) so the sharer knows people arrived.
3. **New-user logging mode:** default to Manual until the user has a tab; in AI mode, check for tabs before showing the input and show example chips.
4. **Landing CTAs** go to `/signup?ref=landing-home` (also `-footer`, `-blog`).
5. **Public previews:** extend `tabInvites.getByToken` (member count, avatars) and add `friends.previewToken`.
6. **Onboarding state:** `user_preference` key `onboarding` with JSON `{ v: 1, intent, dismissedAt }`; checklist progress is derived from live data. The hard gate stays `needsProfileSetup`.
7. **Measurement:** emit `onboarding_step_viewed` / `onboarding_step_completed` / `onboarding_step_skipped` with `{step, entry, platform}` to Rybbit.

## Rough build order

1. Multi-use links + join notifications + landing CTA fix (small, independent, high value).
2. New `/welcome` + invite preview + merged email/code + profile with detected currency/timezone.
3. Intent → create tab → "Who's in?" with placeholders.
4. Platform-aware "Get the app" + notification soft ask, reused from the checklist.
5. Getting started checklist + new-user logging mode.
6. Instrumentation, then iterate on the drop-off data.
