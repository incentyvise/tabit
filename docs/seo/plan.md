# SEO and AI search plan for tabit.in

Written 25 December 2026. Replaces the [17 December plan](./archive/2026-12-17-plan.md), whose Phases 1 to 3 are built. Evidence: [guides and AI answers](./research/2026-12-25-guides-and-ai-answers.md), [topical authority](./research/2026-12-17-topical-authority.md).

## 1. The short version

The pages are good enough. Google hasn't indexed most of them, and nobody else mentions Tab. So:

1. **Explain Tab.** Done in this round.
2. **Get indexed.** Search Console, Bing and the broken `www` address. Maintainer, about an hour.
3. **Get listed** where Google and AI assistants already look. Maintainer, a few each week.
4. **Then wait for data** before writing more. The guide set is now complete, so no new ones before March unless Search Console shows demand.

## 2. Who it's for

**People who share bills all year and have outgrown Splitwise's free plan.** Headline: "The free Splitwise alternative that does more".

| Against | Say | Admit |
| --- | --- | --- |
| Splitwise free | No daily limit, search, charts, conversion | It scans receipts free in the US and UK, and has store apps |
| Tricount | Recurring bills add themselves | It has store apps, and is easier for one trip |
| Spliit | Splitwise import, accounts | It needs no account |
| Spliit Cloud | MCP server, public API, currency rates by date (check whether it has these before saying so publicly) | It also has import and recurring bills |
| Tab (tabapp.co) | A running balance over time | It scans receipts; we don't |

Say "Tab, the free Splitwise alternative" or "Tab (tabit.in)" in listings. "Tab" alone is ambiguous.

## 3. One page per question

| Question | Page | US searches | Job |
| --- | --- | --- | --- |
| splitwise alternative, free alternative | `/splitwise-alternative` | 590 | **Main page.** Every guide links to it |
| bill splitting app | `/` | 4,400 | Brand and category |
| what is Tab, how does it work | `/guides/how-tab-works` | tiny | Source for people and AI apps |
| best bill splitting apps, app for roommates | `/guides/best-bill-splitting-apps` | 260 | Comparison |
| is splitwise free, free limit, daily limit | `/guides/splitwise-free-limit` | 310 | Catches people at the paywall |
| splitwise pro, pro cost | `/guides/splitwise-pro-cost` | 650 | Same |
| import or export splitwise | `/guides/import-from-splitwise` | low | Removes the reason not to switch |
| splitwise mcp | `/mcp` | 70, growing fast | Nobody official to compete with |
| open source, self-hosted | `/open-source-splitwise-alternative` | 10 | What lists and AI answers cite |
| tricount vs splitwise | `/compare/tricount-vs-splitwise` | 190 | Comparison |
| venmo groups | `/compare/venmo-groups-vs-splitwise` | 1,000 | Comparison |
| how to split rent, bills with roommates | `/guides/how-to-split-rent` | 240 | Rent and all other bills |
| roommate agreement | `/guides/roommate-agreement` | 3,600 | Links and downloads |
| how to ask someone to pay you back | `/guides/how-to-ask-someone-to-pay-you-back` | 330 | New reader, fits reminders |
| split bills as a couple, 50/50, by income | `/guides/how-to-split-bills-as-a-couple` | 250 | Reader help. Banks hold the top results |
| split trip or travel costs with friends | `/guides/how-to-split-trip-costs` | 130 | Supports the trip calculator |
| how does splitwise work | `/guides/how-splitwise-works` | 590 | Supporting page. On review |
| is splitwise safe | `/guides/is-splitwise-safe` | 210 | Supporting page |
| calculators | `/tools/*` | 1,600 to 3,600 | Useful without signing up |

**Don't build:** `/for/roommates`, `/for/couples`, `/for/trips`, "simplify debts", or a second page for a wording we already answer. Google counts that as spam, and it splits the links. Also skip "split pay" and "split rent app" (instalment loans) and "splitwise login".

## 4. Done on 25 December

| Change | Why |
| --- | --- |
| **New:** `/guides/how-tab-works` | Nothing explained the product |
| **New:** `/guides/how-to-ask-someone-to-pay-you-back` | Growing demand, small sites rank |
| **New:** `/guides/how-to-split-bills-as-a-couple`, `/guides/how-to-split-trip-costs` | The guides covered roommates but not the other two groups Tab is for. Small demand (see §3), written for readers first. The couples section moved out of the rent guide |
| `/guides`, menu, footer and `llms.txt` put Tab first. Splitwise guides are last on `/guides` and not in the menu | The hub read like a Splitwise help site |
| `/guides/how-splitwise-works` moved down, with a Tab comparison | Supporting page, see the research |
| `/guides/splitwise-free-limit` retitled "Is Splitwise Free?" | 170 searches, up 89%, and a "bypass the limit" question |
| Bills section in the rent guide, roommates question in the apps guide | Tab's best fit was missing from both |
| Spliit Cloud added to the open source page and its data | It's now a named rival |
| Redis and offline claims corrected | They were wrong |
| Homepage links to How Tab works, sitemap date fixed | Internal links and recrawl |

## 5. Next

### Now: get indexed (maintainer)

| # | Task | Done when |
| --- | --- | --- |
| 1 | Merge and deploy this work | The four new pages return 200 |
| 2 | **Search Console:** submit `https://tabit.in/sitemap.xml` | 37 URLs read |
| 3 | Request indexing, in this order: `/splitwise-alternative`, `/guides/how-tab-works`, `/guides/splitwise-free-limit`, `/guides/splitwise-pro-cost`, `/open-source-splitwise-alternative`, `/guides/how-to-ask-someone-to-pay-you-back`, `/` | Each says "requested" |
| 4 | Search Console settings: check that the generative AI control includes the site | It does |
| 5 | **Bing Webmaster Tools:** import from Search Console | Sitemap read |
| 6 | **Fix `www`:** Cloudflare redirect rule, `www.tabit.in/*` to `https://tabit.in/$1`, 301 | `curl -I https://www.tabit.in` shows 301 |

### January: get listed (maintainer)

In order of how likely an AI answer or a searcher is to meet it.

| # | Where | What to do |
| --- | --- | --- |
| 1 | GitHub | Description: "Free, open source Splitwise alternative with Splitwise import, recurring bills and an MCP server". Topics: `splitwise`, `splitwise-alternative`, `expense-splitting`, `self-hosted`, `mcp-server`, `pwa`. Publish a release |
| 2 | AlternativeTo, SaaSHub, opensourcealternatives.to | List Tab under Splitwise. Update the old "Tab It" name |
| 3 | feneas.org | ChatGPT cites its open source list. Write through its contact page |
| 4 | MCP registry, Glama, mcpmarket | "splitwise mcp" is up 1,600%, and these rank for it |
| 5 | Reddit: r/selfhosted, r/opensource | One honest post saying you made it. Read each sub's rules first |
| 6 | Show HN | After the GitHub release |
| 7 | Lifehacker, splitmyexpenses, other list authors | Short email. Lead with free recurring bills and import |
| 8 | awesome-selfhosted | Check its entry rules. It may want more project history |

Never buy links, post as a customer, or ask for reviews in exchange for something.

### Later: only if the data says so

| Signal in Search Console | Do |
| --- | --- |
| A page has 200+ impressions a month and under 1% clicks | Rewrite its title and description |
| A page sits at position 8 to 20 | Add something original, and link to it from two more pages |
| Real queries that no page answers | Add a section to the closest guide first, and a page only if that isn't enough |
| `how-splitwise-works` under 100 impressions a month by 25 March | Move its example, then redirect it |
| Indexed pages don't grow by the end of January | Check "Crawled, not indexed" and improve or merge those pages |

Ideas worth more than another guide: test the seven apps with the same trip and publish the results; an Android listing for the app; a UPI link, before any page for India.

## 6. AI search

What works is the same as for search: be indexed, be accurate, say something others don't, and be mentioned elsewhere.

- **Do:** answer in the first two sentences, show dates and sources, name limits, use tables for facts, keep `how-tab-works` in step with the app.
- **Don't:** write separate "AI" versions, split text into chunks, or add markup hoping for citations. [Google says](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) none of it is needed.
- `llms.txt` stays. Google ignores it, and it builds itself.

**Test these five prompts monthly,** in ChatGPT, Google and Perplexity. Note who's named and what's cited.

1. What is the Tab app at tabit.in and how does it work?
2. What's the best free Splitwise alternative with no daily limit?
3. Which open source, self-hosted app can import my Splitwise data?
4. What free app is best for roommates with recurring bills?
5. Is there an MCP server for splitting expenses?

| | 25 Dec 2026 (ChatGPT) |
| --- | --- |
| 1 | Named, with guessed steps. Cites the homepage and GitHub |
| 2, 3, 4 | Not named |
| 5 | Not tested |

## 7. Rules for every page

1. Answer in the first two sentences.
2. Link each claim about another app to its own page, with the date checked.
3. Include something original: a worked example, a screenshot, a tested result.
4. Say where Tab is worse.
5. Link to three related pages and to `/splitwise-alternative`. A test checks this.
6. No invented reviews, ratings or user numbers.
7. Change `updated` only when the content changed.
8. When the app changes, update `how-tab-works`, the screenshots, `competitors.ts`, `llms.txt.ts` and the README together.

**Every quarter** (next: 17 March 2027): recheck `competitors.ts` against its sources, and search `src/content` for prices and limits written in the text.

## 8. Targets

Judgement calls, not forecasts. Search demand here is small: a good result is hundreds of visits a month.

| Measure | 25 Dec 2026 | End of March | End of June |
| --- | --- | --- | --- |
| Indexed pages | About 10 seen | 26 | 35 |
| Non-brand keywords in the top 100 | 0 | 40 | 120 |
| "splitwise alternative", US | Not in the top 10 | Top 30 | Top 10 |
| Search clicks a month | Unknown | 100 | 400 |
| Genuine linking sites | About 4 | 12 | 25 |
| Test prompts that name Tab | 1 of 4 tested | 2 of 5 | 3 of 5 |

Signups by `ref` matter more than any of these.

## 9. Risks

| Risk | Response |
| --- | --- |
| The name "Tab" is shared by many products | Always add "tabit.in" or "Splitwise alternative" |
| Competitor facts go stale | One data file, checked quarterly |
| AI answers take the clicks | Favour calculators, downloads and message templates that people have to open |
| Guides drift from the app | Rule 8 |
| Trademark complaint | Compare only, no logo, "not affiliated" in the footer |
