# Agent rules

## Before opening a PR

Run all of these from the repo root. Open the PR only when every one passes:

1. `pnpm check` (types)
2. `pnpm lint`
3. `pnpm test`
4. `pnpm build` (everything except the website)
5. `pnpm build:web` (the website)
6. `pnpm db:check` (Drizzle: migrations are consistent and match the schema, so no migration is missing)

Run them on the final commit, after the last edit, not partway through. Fix failures first. If one can't be fixed or run, say so in the PR description. Run them again before pushing more changes to an open PR.
