---
name: release-update
description: Adds an entry to Tab's changelog (What's new in the app and tabit.in/changelog). Use when the user says "release update", "changelog", "what's new", or when a pull request changes something people will notice.
---

# Changelog entry

Every merge to `main` ships, so there is no release step. The entry goes in the same pull request as the change.

1. Open [packages/shared/src/changelog.ts](../../../packages/shared/src/changelog.ts). The comment at the top has the rules.
2. Use today's date. Add to that day if it's already there, otherwise put a new day at the top.
3. Something new goes in `changes`, something repaired in `fixes`. Skip work people won't notice.
4. Write what people can do now, in one or two plain sentences. No version numbers, no "we're excited".
5. For a big feature, offer to draft an announcement (a card on the Tabs page and a notification) with Tab's `draft_announcement` tool once it's live. Only an admin can publish it, on the admin page.
6. A picture is optional: add one by `id` to `ART` in `apps/pwa/components/whats-new.tsx`, and to `apps/web/src/pages/changelog.astro`.
7. Run `pnpm --filter shared test`.

If the pull request merges on a later day, update the date.
