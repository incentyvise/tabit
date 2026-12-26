# Plan: better AI expense entry

Written 17 December 2026 and built the same day. [backend.md](./product/backend.md) describes how it works now. The website work that was planned with it is done: see the [SEO plan](./seo/plan.md).

## Scope

In the app, AI is only for recording expenses, because every call is paid for by the project. People who want to ask questions or do more can connect Claude or ChatGPT, which runs on their own plan.

**Not doing:** receipt photos, and questions about your expenses inside the app.

## 1. Rate limit and MCP placeholders

**Rate limit** (gap 23). `ai.addExpense` can be called without limit, and each call costs money.

- In `packages/rpc/src/procedures/ai.ts`, call `consumeRateLimit` from `queue` (already a dependency) before loading any data. Start with 10 a minute and 100 a day per user, set by environment variables like `MCP_RATE_LIMIT_PER_MIN`.
- Return `TOO_MANY_REQUESTS` with a message that points to manual entry.
- Cap `text` at 2,000 characters. It has no maximum now.
- The limiter allows requests when Redis is down. Set a credit limit on the OpenRouter key as the backstop.

**Uneven splits with placeholders.** The expense service already accepts them. Only the MCP layer refuses.

- In `packages/mcp/src/tools/expenses.ts`, have `buildSplit()` use `p.userId ?? p.id`, then remove `requireMemberUser()` and the limit in `SPLIT_HELP`.
- In `server.test.ts`, change "rejects placeholders in percent splits" to expect success, for percent, shares and custom, on create, update and batch.
- The test "writes nothing when any line is invalid" uses a placeholder percent split as its bad line. Give it a different bad line, such as percentages that don't add to 100.
- Remove the limit from the `/mcp` page.

**Done when:** request 11 in a minute is refused, and an AI app can record "Priya 70%, me 30%" while Priya is a placeholder, with the right balances before and after Priya joins.

## 2. Draft, check, then save

Today the app saves whatever the model returns, and rejects anything it's less than 80% sure of.

**Server.** Add `ai.draftExpense({ text, tabId?, timeZone, answers? })`. It never writes an expense. It returns one of:

```ts
| { kind: "draft"; drafts: ExpenseDraft[]; warnings: string[] }
| { kind: "question"; question: string; field: "tab" | "payer" | "people" | "amount"; options: { id: string; label: string }[] }
```

- Split `ai.ts` into context loading, the model call, and a pure `resolveDraft()` that can be tested without a model.
- Give the model `participants`, not `members`, so placeholders are included. Load them in one query instead of one per tab.
- Treat the model's output as untrusted. Check that every tab and person belongs to the user, amounts are positive, and the split adds up.
- Ask a question when the tab, payer, people or amount is missing or matches more than one. Ask at most two, then open the draft with the field left for the user to fill in.
- Treat names, descriptions and the user's text as data in the prompt, never as instructions.
- Keep `ai.addExpense` while older installed versions of the app still call it. Remove it once `ai_usage_event` shows no calls for 30 days.

**App.**

- Add an `initialDraft` prop to `add-expense-form.tsx`. Two effects reset the people and currency when the form opens, and would wipe the draft. They must run only when there is no draft or the user changes tab.
- `log-expense-ai.tsx` goes: text or voice, then a question with buttons if needed, then the filled-in form, then save through the existing `expenses.create`.
- Keep the typed text when a request fails or the user goes back.

**Tests.** Add Vitest to `packages/rpc`, with unit tests for `resolveDraft()` (wrong ids, two people with the same name, placeholders, bad totals). Add a form test that a draft survives opening.

**Done when:** nothing is saved without the user tapping save, and "dinner 60 with Sam" when there are two Sams asks which one.

## 3. Fuller text and voice

Extend the model's output and `ExpenseDraft`:

| Input | Result |
| --- | --- |
| "I had 40 of the 100, Sam the rest" | Custom split |
| "split 70/30", "Alex pays double" | Percent or shares |
| "yesterday", "last Friday", "on the 3rd" | Date in the user's timezone, never in the future unless they say so |
| "€45", "2,000 yen" | That currency. With no currency, the tab's own |
| "everyone except Mei" | Equal split without Mei |
| "taxi 20, lunch 45 and museum 30" | Three drafts, checked in turn |

- Remove "amount in dollars" from the prompt.
- The server works out totals and rounding, never the model.
- The form stores custom amounts in the tab's currency. Convert from the expense currency at the rate for the expense date, and put any rounding difference on the largest share. `convertCustomSplits` in `packages/services/src/expense.ts` and `customSplitsToTabCurrency` in the MCP package already do this, so share one of them.
- Stop changing the capitals in descriptions: it turns "BBQ" into "Bbq".
- Add about 60 example sentences with expected results, and a script to run them against the real model by hand. It isn't part of `pnpm test`, because it costs money and can vary.

**Done when:** at least 95% of the examples give the right amount, people, split, date and currency or ask a sensible question, and none silently give a wrong amount. If `gemini-2.5-flash-lite` misses that, compare a larger model on the same examples.

## Docs to update

`ai/FEATURES.md`, `docs/product/backend.md` (AI parsing), `docs/product/pwa-screens.md`, `docs/product/gaps.md` (23), the README, and the `/mcp` page.

## Before release

- **Maintainer:** set a credit limit on the OpenRouter key.

## Changes from the plan

- The model is DeepSeek V4.1 Flash through OpenRouter, instead of Gemini with a Google key. It gets 97% of the examples right: [ai-model-comparison.md](./ai-model-comparison.md).
- Answering a question makes no second AI call and doesn't count towards the limits.
- The form converts custom amounts with the helper the split dialog already uses. The MCP and import code keep their own.

## Risks

| Risk | Response |
| --- | --- |
| The model gets an amount wrong | Nothing saves without a check, and the server validates totals |
| AI costs grow | Limits per person, a credit limit on the key, and a monthly look at `ai_usage_event` |
| Follow-up questions mean more calls | Answers reuse the first reading, so they cost nothing |
| Older installed apps break | `ai.addExpense` stays until nobody calls it |
