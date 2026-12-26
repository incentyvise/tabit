# Plan: ready for open source and self-hosting

Status: the PR is being built. Release steps B to D have not started.

## Goal

- Anyone can self-host Tab from the README on their own domain, without a Sequenzy or Doppler account.
- A fresh install never points at `tabit.in`, the maintainer's donation page or the maintainer's support address.
- Personal details that nobody chose to publish are out of the code and the git history.
- tabit.in keeps working exactly as it does now, and nobody is signed out.

The code ships as **one PR from one branch**. The history rewrite can't be part of a PR, so it runs after the PR is merged and deployed.

## Decisions

| Topic | Decision |
| --- | --- |
| Email | Add SMTP. Sequenzy stays supported and tabit.in keeps using it. |
| Time zone | Use the browser's time zone only. Remove IP lookup completely. |
| `docs/seo`, plans and other internal docs | Keep. |
| Git history | Clean it: personal email addresses, other contributors and the old localhost certificate. |
| Merged remote branches | Delete them before the rewrite. |
| Local HTTPS certificates | Remove all support. Local dev uses `http://localhost`. |
| GitHub security settings | On. |
| Unused Doppler keys | Delete after the deploy is confirmed. |
| Author credit | Keep the maintainer's name, website and donation links on the website, README and blog. |

## Already done

- `VAPID_SUBJECT` is set in Doppler `api/prd`. Every other value production needs was already there.
- Secret scanning, push protection and private vulnerability reporting are on.
- Secret scanning opened two alerts. Both are made-up webhook secrets in the API docs, not real ones (step 7).
- The history rewrite was rehearsed on a throwaway clone (see [Rehearsal](#rehearsal)).

## What is wrong today

| # | Severity | Problem | Where |
| --- | --- | --- | --- |
| 1 | Blocker | An empty `BETTER_AUTH_COOKIE_DOMAIN`, which the README asks for, becomes `.tabit.in`. Browsers reject that cookie on any other domain, so sign-in fails. | `cloud-docker-compose.yml` |
| 2 | Blocker | Without Sequenzy, sign-in codes are logged at `debug`. The default level is `info` and compose doesn't pass `LOG_LEVEL`, so nobody sees the code. | `packages/auth/src/index.ts`, `packages/otel/src/index.ts` |
| 3 | High | Compose passes unset variables as empty strings, but the code falls back with `??`, which keeps an empty string. An empty `PWA_URL` gives broken invite and push links. | `mcp-config.ts`, `invite-link.ts`, `push-delivery.ts` |
| 4 | High | Every install trusts `app.tabit.in` and `admin.tabit.in` for signed-in requests, plus localhost in production. | `packages/auth/src/index.ts`, `packages/shared/src/cors.ts` |
| 5 | High | Opening the app can send the user's IP address to `ipwho.is`. | `packages/rpc/src/request-timezone.ts` |
| 6 | Medium | `MCP_ENABLED` and `MCP_RATE_LIMIT_PER_MIN` are documented but never reach the container. | `cloud-docker-compose.yml` |
| 7 | Medium | Copying `.env.example` adds the maintainer's donation link to someone else's app. | `.env.example`, `apps/pwa/dev.example.env` |
| 8 | Medium | Push notifications name `support@tabit.in` as the contact, and Discord alerts load their picture from `app.tabit.in`. | `push-delivery.ts`, `packages/shared/src/discord.ts` |
| 9 | Medium | `pnpm dev` and the database scripts require Doppler. | `package.json` files |

## The PR

One commit per step, so each can be reviewed alone.

### 1. One required address

- Add `packages/shared/src/env.ts` with a helper that trims a variable and treats an empty one as unset. Use it wherever a URL or origin is read.
- `PUBLIC_URL` becomes the only address a self-hoster sets. `PWA_URL`, `CORS_ORIGIN` and `BETTER_AUTH_TRUSTED_ORIGINS` fall back to it.
- Use one function for the app's address in invite links, push links and MCP sign-in, instead of three separate fallbacks.
- Remove the hardcoded `tabit.in` origins. Allow localhost origins only when `NODE_ENV` isn't `production`.
- Leave `VITE_API_URL`, `VITE_BACKEND_URL` and `LEGACY_API_URL` alone. They go at the cutoff in [single-origin-plan.md](./single-origin-plan.md).

### 2. Startup check

- Add `apps/api/src/env.ts`, run by `entrypoint.sh` before migrations and imported first by the API.
- In production, stop with a message naming the variable when `DATABASE_URL`, `PUBLIC_URL` or `BETTER_AUTH_SECRET` is missing, or when the secret is still the example value.
- Warn, but start, when the secret is under 32 characters, no email provider is set, or `WEBHOOK_SECRET_ENCRYPTION_KEY` is missing.
- The check can't use `${VAR:?}` in compose: with Doppler, the values only exist inside the container.

### 3. Compose

- Remove every `tabit.in` default. `BETTER_AUTH_COOKIE_DOMAIN`, `LEGACY_API_URL` and `ADMIN_URL` default to empty.
- Default `VITE_PWA_URL` to `PUBLIC_URL`. tabit.in gets this value from Doppler at build time.
- Pass through `MCP_ENABLED`, `MCP_RATE_LIMIT_PER_MIN`, `API_RATE_LIMIT_PER_MIN`, `LOG_LEVEL`, `APP_NAME`, `VAPID_SUBJECT` and the email settings.
- Keep the old `NEXT_PUBLIC_*` fallbacks, so existing `.env` files still work.

### 4. Email

- Move sending out of `packages/auth/src/index.ts` into `packages/auth/src/email.ts`, with three choices in this order:
  1. SMTP, when `SMTP_HOST` is set
  2. Sequenzy, when `SEQUENZY_API_KEY` is set
  3. The container log
- SMTP settings: `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` (on for port 465) and `EMAIL_FROM`. `EMAIL_FROM` is required with SMTP.
- Use `nodemailer` 10.6.6. Version 11.3.0 came out today, which is too new to trust.
- The log fallback writes straight to standard output, never through `otel`, so codes can't reach a log service.
- Subjects and wording stay the same.

### 5. Time zone

Onboarding already does this the best way. `detectLocale()` reads the time zone from the browser, with no request or permission prompt, and also picks a likely currency. It stays correct behind a VPN, where an IP lookup is wrong.

The IP lookup only affects the suggestion on the Currency and time zone page, where it wrongly wins over the device. It still runs whenever preferences load.

- Use `detectLocale()` on that page too (`apps/pwa/app/(app)/me/region/page.tsx`).
- Remove `suggestedTimezoneFromRequest`, the `ipwho.is` call, the Cloudflare time zone headers and `TIMEZONE_IP_LOOKUP`. Older installed apps cope with the field missing.
- Delete `apps/api/src/lib/request-timezone-suggestion.ts`, an unused copy.
- Move `parseValidIanaZone` to its own file, because AI entry uses it. Saving already rejects invalid time zones.
- Don't change saved time zones. An unset one still means UTC, because choosing UTC saves it as unset.

### 6. Local HTTPS certificates

Browsers treat `http://localhost` as secure, so service workers, install and push all work without certificates. The `run-local` skill already works this way.

- Delete `scripts/generate-https-certs.js` and both `generate-https-certs` scripts.
- Remove certificate loading from the PWA and admin Vite configs, and merge the PWA's `dev:http` into `dev`.
- Change `https://localhost` to `http://localhost` in code, env examples and docs.
- Remove the HTTPS sections from the README and `ai/SOUL.md`. Keep `*.pem` in `.gitignore` as a safeguard.

The cost: a phone opening the dev server over Wi-Fi can't test install or push. Use a deployed build for that.

### 7. Personal details

- Blank `VITE_DONATE_URL` in `.env.example`, and delete the separate API and PWA examples, which the root one now covers. tabit.in's donate button comes from Doppler and stays.
- Replace the maintainer's name with the existing sample people in tests, `ai/SOUL.md` and `docs/mcp-server-plan.md`.
- Use "maintainer" for task owners in `docs/seo` and `docs/ai-native-plan.md`.
- Replace the other product's name in the webhook and API tests with `example` domains. Keep the lookalike-domain cases, which test security.
- Swap the two sample webhook secrets for ones that are clearly fake, regenerate `openapi.json` and close both alerts as false positives.
- Read the push contact from `VAPID_SUBJECT`, falling back to `PUBLIC_URL`. Load the Discord picture from `PUBLIC_URL`.

### 8. Running without Doppler

- Add `scripts/with-env.mjs`. It loads the root `.env` if there is one, and otherwise uses `doppler run`. If neither is available, it says what to do.
- Use it for the dev, start and `db:*` scripts. The maintainer's checkout has no `.env`, so it keeps using Doppler.
- Keep `.doppler.yaml`. It holds project names, not secrets.

### 9. Docs and community files

- Split `.env.example` into a short required part and an optional part.
- Rewrite the README's self-hosting section around `PUBLIC_URL`, and cover SMTP and signing in without email.
- Fix the website's self-hosting guide. It still says Tab runs as four services.
- Rewrite `ai/SOUL.md` from scratch. It still held 53 lines from another person's first version, so this has to happen before their commit can go (step D).
- Update `ai/FEATURES.md` and `docs/product`.
- Add `CONTRIBUTING.md`, `SECURITY.md` (pointing to GitHub's private reporting) and issue templates.

### 10. CI

- Add a GitHub Actions workflow for pull requests that runs the checks in `AGENTS.md` one at a time, with a Postgres service.
- Add a job that builds the Docker image, starts it with only the required variables, waits for `/health` and signs in with the code from the container log. This matters because Docker isn't installed on the dev machine.
- Give workflows read-only permissions and no secrets, so pull requests from forks are safe.

## Tests

Automated:

- Empty and missing variables fall back correctly for every URL.
- On a custom domain, no trusted origin contains `tabit.in` or localhost.
- With tabit.in's production values, the origins, cookie domain, MCP addresses and links are the same as today.
- The email provider order, a missing `EMAIL_FROM`, and codes never reaching `otel`.
- The startup check's errors and warnings.

By hand, using the `run-local` skill: sign in, go through onboarding, open the time zone page, and send a push notification over `http://localhost`.

Then run every pre-PR check in `AGENTS.md`, one at a time.

## Release order

### A. Before the first push

1. Maintainer: in GitHub's email settings, turn on **Keep my email addresses private** and **Block command line pushes that expose my email**. Without the first, merging this PR could put the address back into `main`.
2. Set this repo's git email to the maintainer's GitHub noreply address. Other repos aren't affected.

### B. Merge and deploy

1. Change the `https://localhost` values to `http://` in Doppler `dev` and `dev_personal` for `api`, `pwa` and `admin`. Do this at merge time, because older branches still use certificates.
2. Merge and deploy.
3. Check on tabit.in: an existing session still works, a new sign-in email arrives, push works, the admin opens, and an MCP client on the old address still connects.
4. Delete the unused `certs/` folder in the main checkout.

To undo, redeploy the previous commit. There are no database migrations.

### C. Clean up Doppler

Once B is confirmed, delete these from every config that has them:

- `PLUNK_BASE_URL` and `PLUNK_SECRET_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`
- `VITE_REALTIME_URL`
- `TIMEZONE_IP_LOOKUP`

Deleting a key from Doppler doesn't cancel it. The maintainer should also revoke the Plunk and Google keys with those providers.

### D. Rewrite the git history

Wait until B is confirmed, and get an explicit go-ahead first, because this force-pushes `main`.

**What changes**

- The maintainer's personal email becomes their GitHub noreply address on every commit.
- The one outside contribution, the first `CLAUDE.md`, is removed rather than credited to someone else. Every version of `CLAUDE.md` and `ai/SOUL.md` that contains its text is dropped, up to the rewrite in this PR.
- The commit made by Cursor becomes the maintainer's, and AI co-author lines are removed from commit messages.
- `apps/pwa/certificates/` disappears from every commit.
- Every affected commit gets a new ID, and GitHub's "Verified" badge is lost on rewritten merge commits. File contents on `main` stay identical.

**Steps**

1. Pause other work on the repo. Confirm that every worktree is clean and no PR is open.
2. Save a full backup with `git bundle create <file> --all`, outside the repo. Keep it private, because it contains what is being removed.
3. Delete the remote branches whose PRs are merged. On 26 December that was all 33 branches except `main`.
4. In a fresh mirror clone of the local repo, run `git filter-repo` with a mailmap, `--invert-paths --path apps/pwa/certificates`, a message callback for the co-author lines, and the old `CLAUDE.md` and `ai/SOUL.md` blobs stripped by ID. Keep the mailmap outside the repo, because it lists the old addresses.
5. Check that `main` has the same tree ID as before, one author, no old addresses, no certificate files, and none of the removed text.
6. Push `main` with `--force-with-lease`, pinned to the old commit ID.
7. Move each local branch and worktree to its rewritten commit, then clear the old commits from the local repo. Otherwise a later push could bring them back.
8. Check that the Dokploy and Cloudflare builds triggered by the push succeed.

To undo, push `main` from the backup.

**What a rewrite can't remove**

- **Pull request copies.** GitHub keeps the old commits of all 42 pull requests in read-only refs. Only GitHub Support can remove them, and it may decline for email addresses.
- **The fork.** One public fork has the old history. Only its owner can delete it, and old commits can stay reachable by ID while it exists.
- **Existing clones and archives.**

So this cleans what people see and clone from now on, but the old addresses can't be treated as private again. The certificate only ever covered localhost and one home network address, so its remaining risk is low.

### Rehearsal

Tested on 26 December on a throwaway mirror clone of GitHub:

- 281 commits were processed in under a second.
- `main` kept its 204 commits and an identical tree.
- The maintainer's address and the certificate files were gone from every ref. This run didn't cover the outside contribution or co-author lines, so rehearse again before the real one.
- All 6 local worktrees were clean, and no local-only branch had unmerged commits.

## Needs the maintainer

1. Change the two GitHub email settings (A1), before the first push.
2. Review and merge the PR.
3. Revoke the old Plunk and Google keys (C).
4. Give the go-ahead for the rewrite (D).
5. After the rewrite, send GitHub Support a request to clear the old pull request copies, and ask the fork's owner to delete or recreate it.

## Out of scope

- The `api.tabit.in` cutoff planned for 1 February 2027.
- Published Docker images and versioned releases. They would make self-hosting easier and are a good next step.
