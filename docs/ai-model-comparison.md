# AI model comparison for expense entry

Run on 17 December 2026 through OpenRouter, with training on prompts blocked and thinking off. There are 101 made-up sentences: 66 used to tune the prompt, and 35 fresh ones written before tuning and never used for it.

**Choice: `deepseek/deepseek-v4.1-flash-1214`.** It's the only one that passed our 95% bar in all three runs.

| | DeepSeek V4.1 Flash | Qwen4 35B | Gemini 2.5 Flash-Lite |
|---|---|---|---|
| Right before the fixes | 55% | 59% | 82% |
| **Right after the fixes** (3 runs) | **97.0%** (96, 97, 98) | 94.7% (94, 93, 97) | 85.1% (85, 85, 85) |
| Fresh sentences only, after | 96% | 92% | 86% |
| Wrong amount with no warning | 0 | 0 | 0 |
| Half of answers within | 1.8 to 2.2 s | 1.5 to 1.8 s | 2.3 to 2.4 s |
| 95% of answers within | 2.9 to 4.3 s | 2.5 to 3.0 s | 2.8 to 3.5 s |
| Cost per 1,000, as tested | $0.07 to $0.12 | $0.05 to $0.07 | $0.09 to $0.10 |

- Costs are lower than real use will be: the test repeats one prompt, so hosts give a caching discount.
- Times were measured from a laptop, four requests at once.
- Picking DeepSeek hosts by speed cut the typical time to 1.3 to 1.5 s, but accuracy fell to 88 to 89% and the cost rose about fivefold. Nearly all of the fastest run went to Particle AI, so `model.ts` leaves that host out.

## What the fixes were

The models now report only what the text says, and code does the rest:

- Adding the user to "dinner with Mei", and the payer to the split.
- Working out dates such as "on the 28th".
- Going back to the typed name, so "Sam" still asks which Sam when the model answers "Sam Lee".
- Matching part of a group's name, such as "flat gas bill".

## Run it again

`OPENROUTER_API_KEY=... pnpm --filter rpc eval:ai [model] [only-texts-containing]`. One run costs about a cent.
