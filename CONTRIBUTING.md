# Contributing to Tab

Bug reports, fixes and ideas are welcome. For a large change, open an [issue](https://github.com/incentyvise/tabit/issues) first, so we can agree on the approach before you spend time on it.

## Set up

Follow [Local development](README.md#local-development) in the README. You need Node.js 26, pnpm 10 and PostgreSQL. You don't need Doppler or any paid service.

[ai/SOUL.md](ai/SOUL.md) explains how the code is organised.

## Before you open a pull request

Run these from the repo root:

```bash
pnpm check
pnpm lint
pnpm test
pnpm build
pnpm build:web
```

- Add tests for behaviour you change.
- Add a line to [ai/FEATURES.md](ai/FEATURES.md) for a new feature.
- If people will notice the change, add it to [the changelog](packages/shared/src/changelog.ts).
- Include a screenshot when you change the interface.
- Use made-up names and `example.com` addresses in tests and screenshots.
- Never commit secrets, `.env` files or real people's data.

`pnpm test` skips the tests that need a database. CI runs them for you. To run them yourself, use a separate database:

```bash
export TEST_DATABASE_URL=postgresql://localhost:5432/tabit_test
DATABASE_URL=$TEST_DATABASE_URL pnpm --filter db db:migrate
pnpm --filter data test:db
pnpm --filter queue test:db
```

## License

Tab is licensed under [AGPL-3.0-only](LICENSE), and contributions are accepted under the same license.
