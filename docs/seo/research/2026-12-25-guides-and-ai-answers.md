# Guides and AI answers: findings (25 December 2026)

Sources: DataForSEO (US, English, Google desktop; ChatGPT answers), live checks of tabit.in, Google's own documentation, and each competitor's own pages. Keywords are in [2026-12-25-keywords-us.csv](./2026-12-25-keywords-us.csv); blank cells weren't collected. What we do about it is in the [plan](../plan.md).

## Conclusions

1. **The site explained Splitwise and never explained Tab.** ChatGPT, asked how Tab at tabit.in works, had only the homepage and GitHub to cite. It filled the gaps with generic steps and got the sign-in wrong ("magic link"; it's a code).
2. **`/guides/how-splitwise-works` is a supporting page, not a lead page.** Keep it, move it down, and make it lead to Tab. Reasons below.
3. **Tab is missing from every AI answer we want to be in,** including two where it fits best: open source with Splitwise import, and roommates with recurring bills.
4. **More pages won't fix that alone.** Those answers cite third-party lists, Reddit and GitHub. Listings matter more than the next guide.
5. **One new guide is worth writing:** asking someone to pay you back. Demand is growing, small app blogs already rank, and Tab has reminders.

## Do we need "How Splitwise works"?

| For | Against |
| --- | --- |
| 590 searches a month, difficulty 13, up 23% | Splitwise holds several of the top results, and searchers mostly want Splitwise's own help |
| Its FAQs match Google's "People also ask" | It wasn't among the 10 pages a `site:` search returned |
| Five other guides linked to it as the explanation of simplified debts | Its basics repeat what Splitwise already says |
| The worked example (six payments become three) is original | A visitor could read it and never learn how Tab works |

**Decision:** keep the URL, put it third in the last section of `/guides`, add a Splitwise and Tab comparison, and link to `/guides/how-tab-works`. Deleting it would save nothing today, and there's no Search Console data to judge it by. **Review on 25 March 2027:** if it has under 100 impressions a month, move the simplified debts example into another guide and redirect.

## State of the site

| Check | Result |
| --- | --- |
| Rankings, US | 1 keyword: "tab it", #37, on `app.tabit.in` |
| Indexed (`site:tabit.in`) | 10 results: home, MCP, guides, support, tools, blog, alternatives, API reference, roommate agreement, why Tab. Most guides aren't there |
| Old name | Several results still say "Tab It". Google hasn't recrawled them |
| Domain rank | 141 / 1000 |
| `www.tabit.in` | Still a 522 error |
| AI crawlers | GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot and Bingbot all get a 200 |
| Sitemap | 33 URLs. The homepage date was out of date |

`site:` results are a sample, not a count. Search Console is the only reliable source, and it wasn't available for this work.

## Search results

**how does splitwise work.** AI Overview citing Splitwise, wikiHow, Investopedia, YouTube and the Guardian. Splitwise takes the top results. People also ask: the downsides, how paying works, where the money goes, how many expenses are free, how to bypass the limit.

**splitwise alternative.** AI Overview names Tricount, Splid, Settle Up, Spliit, Splitser and Splital. Reddit is #1, Lifehacker #2, then mostly small apps' own blogs. Ranking pages average under one linking site. Tab isn't in the top 10.

**how to ask someone to pay you back.** Reddit and money blogs, but also small app sites at #4 and #8, both cited in the AI Overview. People also ask: how to ask politely, how to remind politely, what if they ignore you, how to get paid without court.

**how to split bills with roommates.** Banks, Reddit and Quora, for 30 searches a month. Covered by a section in the rent guide.

**simplify debts.** Mostly about personal debt. Not worth its own page.

**how does tab work.** 210 searches, but for many products called Tab. Don't expect ranking traffic from it. The page is for people and AI apps already asking about this Tab.

## What ChatGPT answers

| Question | Names | Cites | Tab? |
| --- | --- | --- | --- |
| What is the Tab app at tabit.in and how does it work? | Tab | Homepage, GitHub | Yes, with guesses |
| Best free Splitwise alternative with no daily limit | Tricount, Sesterce, Spliit, EvenOut | bananasplitapp, serplark, tryoutlayr, evenoutapp | No |
| Open source, self-hosted, imports Splitwise | Spliit Cloud, Cospend, SplitPro, IHateMoney | GitHub, feneas.org, manawg.com, evenoutapp | No |
| Free app for roommates with recurring bills | SplitMyExpenses, Tricount, Splitwise, Spliit | Mostly their own sites | No |

One run each. AI answers change between runs, so read these as examples.

Google's AI Overviews for "splitwise alternative" cite Lifehacker and splitmyexpenses.com most (9 each), then tricount.com, splital.com, getcino.com and an Instagram reel (6 each), Spliit's GitHub (5), splitser.com (4) and two Reddit threads (3 each).

## What Google says about AI search

From [Google's guide to AI features](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide):

- `llms.txt` is ignored by Google Search. It neither helps nor harms. Ours is kept for other assistants and costs nothing.
- No special markup, chunking or writing style is needed. A page has to be indexed and allowed to show a snippet.
- What matters most is unique content that doesn't repeat what others say.
- Making a page for each wording of a question, mainly to rank, breaks the spam policy on scaled content.
- FAQ rich results ended on 7 May 2026. Our FAQs stay because readers use them, not for a special result.
- Search Console has a setting for Search's generative AI features. The default looks to be on, but check it.

Third-party studies say AI-cited pages are newer than average, and that a vendor's own "best apps" list is often cited without the vendor being recommended. Treat those as hints: we didn't check the methods.

## Errors found in our pages

| Page | Problem |
| --- | --- |
| Open source alternatives, "Why I built Tab" | Said Tab needs Redis. It was removed in #37 |
| Open source alternatives | Said only Tab and Cospend import Splitwise expenses. Spliit Cloud does too |
| README | Said changes made offline are sent later. Only replies to requests are |
| `/guides` | Led with Splitwise, and none of its shortcuts were about Tab |

## New competitor: Spliit Cloud

[A community fork of Spliit](https://github.com/antonio-ivanovski/spliit-cloud), not run by Spliit. MIT licence, about 100 stars, hosted at spliit.cloud. Has accounts (including anonymous ones), Splitwise CSV import and recurring expenses. It's the closest open source rival to Tab, and ChatGPT already names it.

## Not checked

- Search Console, Bing and signups by `ref`.
- Sesterce: its site didn't load, so our pages say nothing about it.
- Perplexity, Gemini and Copilot answers.
