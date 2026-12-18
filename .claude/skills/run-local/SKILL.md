---
name: run-local
description: Run the Tab It API and PWA locally without Doppler (throwaway Postgres + Redis, seeded user and tabs) to check a PWA change in the browser. Use when asked to run, start, screenshot or visually check the app.
---

# Run Tab It locally

Doppler has no `tabit` config for this machine's token, so these scripts set up
everything by hand. Needs Homebrew `postgresql` (initdb, pg_ctl, psql) and
`redis`, and `pnpm install` done at the repo root.

```bash
S=.claude/skills/run-local/scripts
$S/start.sh          # Postgres :55432, Redis :6390, migrations, API :3001, PWA :3003
$S/seed.sh           # alex@example.test + "Goa trip" and "Flat" tabs; prints tab ids
$S/stop.sh           # always run when done (--wipe also deletes the database)
```

State and logs live in `$TMPDIR/tabit-local` (`api.log`, `pwa.log`, `pg.log`).

## Sign in the browser

Open `http://localhost:3003` (mobile size, e.g. the iPhone 12 Pro preset). The
email code isn't logged at `LOG_LEVEL=info`; read it from the database:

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

Then reload. Run `seed.sh` first so the profile is complete; otherwise the app
sends you to onboarding.

## Gotchas

- An "Update available" dialog may cover the first load (dev service worker):
  click "Update now".
- `ws://localhost:3002` errors in the console are the realtime server, which
  isn't started; the app works without it.
- The AI tab needs `OPENROUTER_API_KEY` in `$TMPDIR/tabit-local/api.env`, then
  restart. Without it, set `localStorage.add_expense_preference = 'manual'`.
- Toasts close after about 4 seconds; click their actions from a script that
  waits for `[data-sonner-toast] button[data-button]`.
