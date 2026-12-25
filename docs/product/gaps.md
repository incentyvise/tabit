# Known gaps and issues

Found while documenting the app (November 2026), updated when onboarding v2 was built (December 2026). Grouped by how much they hurt a new user. Numbers are kept stable so other docs can refer to them.

## Fixed with onboarding v2

1. Invite links and QR codes were single-use. They now work for anyone until they expire (30 days) or are reset.
2. Link/QR joins didn't notify the sharer. They now do.
3. AI was the default logging mode with nothing to log into. `/expense/new` now starts on Manual for people who split with nobody yet, and AI mode says so up front.
4. Timezone and currency were never asked. Both are detected from the device and confirmed on the profile step.
5. Landing CTAs pointed to `/login` with no attribution. They now go to `/signup?ref=landing-…`.
7. `/tabs` had a bare empty state. It now has buttons, plus a getting-started checklist for new accounts.
8. There were no product analytics. The PWA now sends onboarding events and pageviews to Rybbit when configured.
9. The Splitwise import help text had the sign backwards (positive means paid).
- Validation and server errors were invisible in the PWA's forms (wrong code, taken name, failed save), and some forms couldn't be resubmitted after an error. Fixed in `apps/pwa/lib/form-zod.ts` and the forms that use it.

## Still open for new users

6. **Core concepts are only partly explained.** The flow separates "a group" from "one friend", but nothing explains that adding a friend creates a tab, or what "settle" means.
7. Fixed with the UI refresh: every empty screen says what to do next.

## Confusing

10. Mostly fixed: `/me/notifications` says what they cover and what state this device is in. There is still no way to turn push off in the app or choose types.
11. Lists and detail pages show `createdAt`, not the expense date the user picked; the chart uses the expense date.
12. Fixed: the Activity tab's red dot meant "app update ready"; updates are silent now.
13. Fixed: a tab with only you in it offers inviting instead of settling.
14. Permissions are inconsistent and unexplained: any member can remove any member or edit any expense, but only the owner can merge placeholders.

## Missing features

15. No list of recurring rules; the schedule and split can't be edited, only paused.
16. No leave tab, delete/archive tab, unfriend, or view of outgoing friend requests/tab invites.
17. By choice: dark mode only, no theme setting.
18. No email invites for non-users and no welcome email; Sequenzy is used only for OTPs.
19. Placeholders can't be claimed by the person they represent; the owner must merge manually after the person joins.
20. Offline writes: only push Accept/Reject actions are queued; expenses and payments fail offline. The form says so and keeps what was typed.

## Risky

21. Fixed: **Log out** asks first.
22. Fixed: **Clear saved data** says what is lost and asks first.
23. Fixed: AI expense entry is limited to 10 requests a minute and 100 a day per person.
24. `tabs.addMember` adds any existing user by email with no consent or notification (not exposed in the UI).

## Accessibility (found while testing the onboarding on 12 screen setups)

25. Fixed: links and small text use a lighter blue; the brand blue is for surfaces.
26. Fixed: icon buttons have names.
27. Mostly fixed: main controls are at least 44px; some inline links are smaller.
28. Fixed with the new tab page and bottom bar; not rechecked at 160% text size.
