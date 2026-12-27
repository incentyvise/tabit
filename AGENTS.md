# Agent rules

## Before opening a PR

Run all of these from the repo root. Open the PR only when every one passes:

1. `pnpm check` (types)
2. `pnpm lint`
3. `pnpm test`
4. `pnpm build` (everything except the website)
5. `pnpm build:web` (the website)

Fix failures first. If one can't be fixed or run, say so in the PR description. Run them again before pushing more changes to an open PR.

## Changelog

When a pull request changes something people will notice, add it to `packages/shared/src/changelog.ts` in the same pull request. The app (You → What's new) and tabit.in/changelog both show it. The rules are at the top of that file. A card and notification for a big feature are separate: an admin publishes them on the admin page.

## Design

The app, website and admin share `packages/design`: colours, fonts, corner radius, button styles, faces and the logo. Change those there, and use its names (`bg-card`, `text-soft`) instead of hex values.

## Dev database

All branches share one local dev database: `postgresql://tabit@localhost:55432/tabit`, stored in `~/.tabit-dev`. Start it with `.claude/skills/run-local/scripts/db.sh`, or run the whole app with the `run-local` skill. Don't create another Postgres, and never wipe or reset this one. A branch with new migrations gets its own copy from the same script. Database tests use `tabit_test`, not `tabit`.
