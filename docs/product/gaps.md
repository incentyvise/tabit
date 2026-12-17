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
7. `/friends` and `/activity` still show a one-line empty state.

## Confusing

10. Push settings copy says notifications cover "friend requests or tab invites"; they cover expenses, settlements, reminders, pokes, and reactions too. Test buttons look like developer tools. There is no way to turn push off or choose types.
11. Lists and detail pages show `createdAt`, not the expense date the user picked; the chart uses the expense date.
12. The Activity tab's red dot means "app update ready", not new activity.
13. Settle is shown on a group tab where you are alone.
14. Permissions are inconsistent and unexplained: any member can remove any member or edit any expense, but only the owner can merge placeholders.

## Missing features

15. No list of recurring rules; schedule/template can't be edited; the "needs fix" page asks you to fix the template with no way to do so.
16. No leave tab, delete/archive tab, unfriend, or view of outgoing friend requests/tab invites.
17. No theme setting (dark default; `components/theme-toggle.tsx` unused).
18. No email invites for non-users and no welcome email; Sequenzy is used only for OTPs.
19. Placeholders can't be claimed by the person they represent; the owner must merge manually after the person joins. Splitwise import can't map columns to placeholders.
20. Offline writes: only push Accept/Reject actions are queued; expenses and settlements fail offline.

## Risky

21. **Log Out** has no confirmation.
22. **Bust cache** wipes all localStorage (voice settings, AI/Manual preference, theme) without warning.
23. `ai.addExpense` has no rate limit or quota.
24. `tabs.addMember` adds any existing user by email with no consent or notification (not exposed in the UI).

## Accessibility (found while testing the onboarding on 12 screen setups)

25. Light theme secondary text (`--muted-foreground` in `apps/pwa/src/globals.css`) has about 3:1 contrast; 4.5:1 is recommended. Primary-coloured text on dark is about 3.5:1.
26. Icon-only nav links (+ and Me) and some selects have no accessible name.
27. Several older controls are smaller than 44px.
28. With text at 160%, the tab page's action row scrolls sideways and the bottom nav labels overlap.
29. The top bar logo is a black square in the light theme.
