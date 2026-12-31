---
name: run-local
description: Run the Tab It API and PWA locally without Doppler (the shared dev database, with test users and tabs) to check a PWA change in the browser. Use when asked to run, start, screenshot or visually check the app, or when anything needs a dev database.
---

# Run Tab It locally

These scripts set up everything without Doppler or a `.env`. Needs Homebrew `postgresql` (initdb, pg_ctl, psql) and
`pnpm install` done at the repo root.

```bash
S=.claude/skills/run-local/scripts
$S/start.sh          # database :55432, migrations, API :3001, PWA :3003
$S/start.sh --admin  # the same, plus the admin console :3004/admin/ (sign in as admin@example.test)
$S/seed.sh           # a year of data for alex@example.test (adds only what is missing)
$S/stop.sh           # always run when done; the database keeps running
$S/db.sh             # only the database: starts it, migrates, prints DATABASE_URL
```

Logs live in `$TMPDIR/tabit-local` (`api.log`, `pwa.log`, `admin.log`).

## The dev database

Every branch and worktree uses the same one: `postgresql://tabit@localhost:55432/tabit`,
stored in `~/.tabit-dev`. Don't start another Postgres or wipe this one. Data
stays between branches, so add what you need and leave the rest alone.

- **A branch with new migrations** (files in `packages/db/drizzle` that aren't on
  `main`) gets its own copy, `tabit_branch_<branch>_<hash>`, because they would break the
  other branches. The scripts do this by themselves; `db.sh` prints the address.
  Once merged, `main` migrates the shared one. Delete the copy before the branch
  goes: `stop.sh --drop-copy`.
- **Database tests** use `tabit_test` on the same server
  (`TEST_DATABASE_URL=postgresql://tabit@localhost:55432/tabit_test`), never `tabit`.
- **Test data** comes from `seed.mjs`: about 25 people, group and one-to-one tabs in
  several currencies, payments, reactions, edits, repeating expenses and waiting
  requests. It uses the real API, so extend it there when a feature needs data.
- `pnpm db:push` and `db:migrate` use the root `.env` or Doppler, so not this database.

## Sign in the browser

Open `http://localhost:3003` (mobile size, e.g. the iPhone 12 Pro preset). The
email code is printed in `api.log`, or read it from the database:

```js
// in the page
await fetch('/api/auth/email-otp/send-verification-otp', {method:'POST',
  headers:{'content-type':'application/json'},
  body: JSON.stringify({email:'alex@example.test', type:'sign-in'})})
```
```bash
$S/otp.sh alex@example.test
```
```js
await fetch('/api/auth/sign-in/email-otp', {method:'POST',
  headers:{'content-type':'application/json'},
  body: JSON.stringify({email:'alex@example.test', otp:'<code>'})})
```

Then reload. `alex@example.test` has a complete profile and tabs; a new email
goes through onboarding.

## Gotchas

- An "Update available" dialog may cover the first load (dev service worker):
  click "Update now".
- The AI tab needs `OPENROUTER_API_KEY` in `$TMPDIR/tabit-local/api.env`, then
  restart. Without it, set `localStorage.add_expense_preference = 'manual'`.
- Toasts close after about 4 seconds; click their actions from a script that
  waits for `[data-sonner-toast] button[data-button]`.
- The API runs with `BACKGROUND_JOBS=queues`: notifications and webhooks are
  delivered, but the crons (recurring expenses, prunes, FX warm) and the
  webhook sweep don't run. To test a recurring expense, set
  `BACKGROUND_JOBS=all` in `$TMPDIR/tabit-local/api.env` and restart. Another
  worktree's API on the same database may pick up this one's queue jobs.
