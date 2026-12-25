# SEO plan for tabit.in

Researched 17 December 2026 with DataForSEO (rankings, keyword volumes, live search results, backlinks, Lighthouse), live checks of every public page, and a read of `apps/web` and `apps/pwa`. Done so far: the Tab name, importing to placeholders, Phase 1 except `www` (1.4), Phase 2 and Phase 3. Phase 2, Phase 3 and the API header (1.3) go live when they are merged and deployed.

**Next, all for Parth:** Search Console and Bing (0.1, 0.2), the `www` redirect (1.4), then the listings in Phase 5. Six more guides are done too, chosen from [later keyword research](./research/2026-12-17-topical-authority.md).

Volumes are Google Ads monthly averages. Traffic figures are DataForSEO estimates: use them to compare sites, not as real visit counts.

## 1. Summary

- **Tab is invisible in search.** It ranks for 1 keyword in the US and 2 in India, all brand-like, all below position 35, and all on `app.tabit.in`. DataForSEO finds no rankings for `tabit.in` itself.
- **The cause is missing pages, not a broken site.** Lighthouse SEO is 100 and the homepage is fast, but the sitemap has 4 URLs. The small competitors that get non-brand traffic have a page per question.
- **The best keywords are winnable now.** `splital.com` ranks #3 for "splitwise alternative" with a page that has no backlinks, on a domain rated 44/1000. Tab is rated 141.
- **The niche is small but high intent.** A good outcome is hundreds of search visits a month, not tens of thousands. Comparable sites are estimated at 20 to 300 a month in the US.
- **Tab has two strong angles:** it imports real Splitwise expenses, with people who haven't joined as placeholders, and it has an official MCP server. Don't claim to be the only app with an import: Tricount and Cospend import from Splitwise too, whatever ChatGPT's answer says.

**Order of work:** measure, fix the technical faults, publish the Splitwise alternative pages, build three calculators, then get listed where people and AI assistants look.

## 2. Baseline

| Metric | 17 Dec 2026 |
| --- | --- |
| US ranking keywords | 1 ("tab it", #37, on `app.tabit.in`) |
| India ranking keywords | 2 ("tabit" #54, "tabit login" #55, both on `app.tabit.in`) |
| Non-brand rankings | 0 |
| Domain rank | 141 / 1000 |
| Referring domains | 69 (57 main domains, about 50 of them automated spam) |
| Genuine linking sites | about 3 or 4 (parthkoshti.com, fossshelf.com, opensourcealternatives.to, possibly leonlinks.org) |
| Sitemap URLs | 4 |
| Lighthouse, desktop | Performance 99, Accessibility 100, SEO 100, LCP 0.84 s |
| GitHub | 4 stars, no releases |
| ChatGPT, "best free open source Splitwise alternative" | Not mentioned (Spliit, SplitPro, IHateMoney and Cospend are) |

**Not verified:** whether Google has indexed `tabit.in` (the `site:` query failed, so check Search Console), and mobile Lighthouse.

### Competitors

| Site | Domain rank | Referring domains | Est. US visits/mo | What earns it |
| --- | --- | --- | --- | --- |
| getfinny.app | 239 | 281 | 1,571 | Large article library |
| tricount.com | 358 | 1,955 | 556 | Brand |
| splitser.com | 203 | 275 | 305 | Brand and a "switch from Splitwise" page |
| splitmyexpenses.com | 248 | 380 | 217 | "Free bill splitting apps" article (#4 for "bill splitting app"), calculators |
| goodshare.app | 29 | 111 | 181 | One rent calculator is over half of it |
| splital.com | 44 | 146 | 20 | `/blog/splitwise-alternative` (#3) |
| spliit.app | 225 | 405 | 23 | Homepage only, no content |
| **tabit.in** | **141** | **69** | **~0** | |

Two lessons. Authority is not the barrier, because goodshare and splital rank with far less than Tab. Being the popular open source option is not enough either: Spliit has the links but no pages, so it gets almost no search traffic.

## 3. Keyword map

One page per intent. Google Ads merges close variants, so "splitwise alternative" and "splitwise alternatives" are the **same** 590 searches. Don't add them together.

Difficulty (KD) is 0 to 100. "n/a" means not collected.

### Tier 1: people leaving Splitwise

| Page | Main keyword | US | India | KD | Also covers |
| --- | --- | --- | --- | --- | --- |
| `/splitwise-alternative` | splitwise alternative(s) | 590 | 1,000 | n/a; ranking pages average ~1 linking site | apps like splitwise (170 US, 390 IN), free splitwise alternative (70 US, 260 IN) |
| `/guides/splitwise-free-limit` | splitwise free limit | 90 | n/a | n/a | is splitwise free (170 US, 90 IN), daily limit (50), how to get around the limit |
| `/guides/splitwise-pro-cost` | splitwise pro | 480 | 880 | n/a | splitwise pro cost (170, +420% YoY), how much is splitwise pro (110, +320%), cancel subscription (140) |
| `/compare/tricount-vs-splitwise` | tricount vs splitwise | 140 | n/a | n/a | splitwise vs tricount (50) |
| `/guides/import-from-splitwise` | import from splitwise | low | low | n/a | delete splitwise account (40 to 50), splitwise export |
| `/open-source-splitwise-alternative` | open source splitwise alternative | 10 | n/a | n/a | self hosted splitwise (10) |
| `/mcp` | splitwise mcp | 70 (+1,600%) | n/a | 3 | split expenses with Claude or ChatGPT, splitwise api (170) |

UK: "splitwise alternative" 210, "bill splitting app" 590.

The open source page has tiny search volume. Build it anyway: it is the page that directories, GitHub lists and AI assistants will cite, and the Tab listing in one directory already ranks #6 for the term.

### Tier 2: free calculators

| Page | Main keyword | US | KD | Evidence |
| --- | --- | --- | --- | --- |
| `/tools/bill-split-calculator` | bill split calculator | 1,600 (390 IN) | 1 | Page 1 is almost all small single-purpose sites |
| `/tools/rent-split-calculator` | rent split calculator | 3,600 | n/a | goodshare is #5 with no backlinks. Volume is down 62% YoY |
| `/tools/trip-expense-calculator` | trip expense calculator | n/a (480 IN) | n/a | Splitwise and small tools rank nearby; trip expense splitter 210 IN |

Put income-based splitting in the rent calculator and link to it from a section heading (rent split based on income 320, bills based on income 110). Put tip splitting in the bill calculator (tip split 210). Don't build separate pages for these unless Search Console later shows demand.

### Tier 3: category terms

| Page | Main keyword | US | India | Notes |
| --- | --- | --- | --- | --- |
| `/` | bill splitting app / expense splitting app | 4,400 / 590 | 590 / 720 | KD 30 to 49. App stores and big brands lead, but Spliit's homepage is #9 |
| `/guides/best-bill-splitting-apps` | best bill splitting apps | part of the above | n/a | Articles from splittyapp (#7) and splitmyexpenses (#4) rank here |
| `/for/roommates`, `/for/couples`, `/for/trips` | splitwise for roommates 110, for couples 70 | | | Build after Tier 1 is live |

### Do not target

| Keyword | Why |
| --- | --- |
| split rent (22,200), split rent app (12,100), split bills in 4, split pay | These people want pay-in-instalments products such as Flex |
| split calculator (2,900) | Mostly running and swimming pace tools |
| splitwise, splitwise login, splitwise app | They want Splitwise itself |
| 50/30/20 calculator and general budgeting | Traffic that will not sign up |

## 4. Work plan

**P0** blocks or harms results. **P1** is the main growth work. **P2** is useful later. Size: S is one small change, M is one page or feature, L is several.

### Phase 0: measurement

| # | Task | Priority | Size | Who |
| --- | --- | --- | --- | --- |
| 0.1 | Open the Google Search Console domain property for `tabit.in` (a verification record already exists in DNS). Submit the sitemap, inspect all 4 URLs, and record what is indexed. | P0 | S | Parth |
| 0.2 | Add Bing Webmaster Tools by importing from Search Console. Copilot relies on Bing's index. | P0 | S | Parth |
| 0.3 | Confirm Rybbit is on in production for both sites. Give each page's signup link its own `ref` (`alt-splitwise`, `calc-rent`). The app already allows `ref` in `apps/pwa/lib/analytics.ts`. | P0 | S | Code |
| 0.4 | Run PageSpeed Insights on mobile for `/`. Record LCP, INP and CLS. | P1 | S | Either |

**Done when:** a signup can be traced to the page that produced it, and index status is known for every URL.

### Phase 1: technical fixes

| # | Problem | Fix | Priority | Size |
| --- | --- | --- | --- | --- |
| 1.1 | **Done.** **`/support` tells Google it is the homepage.** `app/layout.tsx` sets `alternates.canonical` and `openGraph.url` for every page, so any page that forgets to override them is dropped as a duplicate. Every new page would inherit this. | `src/layouts/Base.astro` takes `title`, `description`, `path` and `image`, and sets canonical, Open Graph and Twitter tags together. A page without a `path` gets `noindex`. | P0 | S |
| 1.2 | **Done.** The app competed with the marketing site: every `app.tabit.in` path returned 200 and could be indexed. | `apps/pwa/nginx.conf` sends `X-Robots-Tag: noindex, nofollow`, and `index.html` has the matching meta tag. Don't block in robots.txt, or Google never sees the noindex. Takes effect after deploy and recrawl. | P0 | S |
| 1.3 | **Done.** `admin.tabit.in` already sends `noindex`. API responses don't. | Add the header to API responses. | P2 | S |
| 1.4 | **`www.tabit.in` shows a Cloudflare 522 error.** The DNS record is there, but nothing answers behind it. | Add a Cloudflare redirect rule: `www.tabit.in/*` to `https://tabit.in/$1`, permanent (301). | P0 | S |
| 1.5 | **Done.** `llms.txt` implied Tab has receipt scanning. It now says it doesn't, and covers the MCP server. | Guides, calculators and posts are added to it automatically. | P1 | S |
| 1.6 | **Done.** Homepage text is sent with `opacity: 0` (61 elements, including the H1) and only appears after JavaScript runs. This delays the largest paint on slow phones. | Render the hero visible. Keep motion for below-the-fold sections or use CSS. | P1 | M |
| 1.7 | **Done.** Blog pages lose their share image, and use the homepage's Twitter tags. | Solved by 1.1. Posts use the site image unless their frontmatter sets `image`. | P1 | S |
| 1.8 | **Done.** Posts have no structured data, author or updated date. | Add `BlogPosting` and `BreadcrumbList` JSON-LD. Show the author and "Last updated". `updated`, `author` and `image` are frontmatter fields in `src/content.config.ts`. | P1 | S |
| 1.9 | **Done.** The sitemap stamps the build time on most pages, which teaches Google to ignore it. | Use real content dates. Drop `priority` and `changeFrequency`. Generate entries from the content folders. | P1 | S |
| 1.10 | **Done.** The homepage description is 208 characters and gets cut off. | "Split bills with roommates, trips and friends. Tab is a free, open source Splitwise alternative with no expense limits, no ads and Splitwise import." (148) | P1 | S |
| 1.11 | **Done.** `/support` is titled "Support Tab \| Tab". | Use "Support the project". | P2 | S |
| 1.12 | **Done.** Leftovers: `keywords` meta, robots rules for `/login` and `/invite` (neither exists here), and a middleware that runs on every request and does nothing. | Delete them. | P2 | S |

**Done when:** each page has its own canonical, title, description and share image; `curl -I https://app.tabit.in/login` shows `noindex`; `www` redirects; the hero is readable with JavaScript off.

### Phase 2: Splitwise alternative pages

**Done.** How it is built: `apps/web/README.md`.

| # | Deliverable | Priority | Size |
| --- | --- | --- | --- |
| 2.1 | Content system: one `pages` collection in `src/content.config.ts`, where the file path is the URL, with one template covering table of contents, comparison table, FAQ, author, updated date, related links and a signup link with `ref`. | P0 | M |
| 2.2 | `src/lib/competitors.ts`: one typed file of competitor facts, each with a source URL and a `checkedAt` date. All tables read from it. Prices and limits are also mentioned in page text, so search `src/content/pages` when one changes. | P0 | S |
| 2.3 | `/splitwise-alternative` | P0 | M |
| 2.4 | `/guides/import-from-splitwise` | P0 | M |
| 2.5 | `/guides/splitwise-free-limit` | P1 | S |
| 2.6 | `/guides/splitwise-pro-cost` | P1 | S |
| 2.7 | `/mcp` | P1 | M |
| 2.8 | `/open-source-splitwise-alternative` | P1 | M |
| 2.9 | `/compare/tricount-vs-splitwise` | P1 | M |
| 2.10 | Homepage: real app screenshots with alt text, and links from the comparison, import and AI apps sections to the new pages. H1: "The free Splitwise alternative that does more" (changed 25 December, see section 9). | P1 | M |
| 2.11 | Navbar and footer: add Compare, Guides and Tools, so every page is within two clicks. | P1 | S |

#### Page briefs

**`/splitwise-alternative`**
- Title: "Free Splitwise Alternatives: 6 Apps Compared". H1: "Six free Splitwise alternatives, compared". Changed 25 December so it doesn't compete with the homepage.
- Open with a direct 50-word answer, then the table of Tab, Splitwise Free and Splitwise Pro.
- Add an honest round-up of six options (Tab, Tricount, Spliit, SplitPro, Splid, Settle Up) with "best for" lines. Every page that ranks compares several apps, so a pure sales page will not match what searchers want.
- Say where others win: Spliit needs no account, Splitwise has store apps and receipt scanning, Tricount has native apps.
- Include a section on India. Demand there is higher than in the US. Don't claim UPI support, because Tab has none.

**`/guides/import-from-splitwise`**
- Numbered steps with screenshots: export from Splitwise, import into Tab, check balances.
- Lead with the strong point: friends don't have to join first. Anyone who hasn't signed up is added as a placeholder, and the tab owner merges them later.
- **State the limits.** Rows paid by more than one person are skipped, payments come in as expenses, and foreign currencies use that day's exchange rate.

**`/guides/splitwise-free-limit`**
- Answer in the first line: free users can add up to 4 expenses a day, [per Splitwise's help centre](https://kb.splitwise.com/pro/what-is-splitwise-pro).
- Then what Pro changes, legitimate ways to cope (combine expenses, spread entries), and alternatives.

**`/guides/splitwise-pro-cost`**
- Splitwise's public Pro page shows no price. The page quotes the in-app purchases on its App Store listings on 17 December 2026: $2.99 to $39.99 in the US, ₹49 to ₹1,399 in India. The listings don't say which plan each price is for, so check in the Splitwise app and make the page exact.

**`/mcp`**
- Title: "Split Expenses with Claude or ChatGPT: the Tab MCP Server".
- Setup steps per client, example prompts, permissions, how to disconnect. Address "splitwise mcp" directly: the results show no official Splitwise server, only third-party ones.

**`/open-source-splitwise-alternative`**
- Fair comparison of Tab, Spliit, SplitPro, IHateMoney and Cospend: licence, hosting, accounts, import, currencies. Link to each repo.
- Self-hosting steps from the README.

**`/compare/tricount-vs-splitwise`**
- Answer the question asked, as a real comparison of those two. Introduce Tab as a third option near the end.

#### Rules for every page

1. Answer the query in the first two sentences.
2. Cite a source and date for each claim about a competitor.
3. Include something original: a screenshot, worked example, or tested result.
4. Link to at least three related pages with descriptive text.
5. No fake ratings or reviews, and no review schema without real reviews.
6. Recheck competitor facts every quarter and update the date only when something changed.

### Phase 3: calculators

**Done.**

| # | Deliverable | Priority | Size |
| --- | --- | --- | --- |
| 3.1 | `/tools/bill-split-calculator`: equal or by item, with tax, tip and discount | P1 | M |
| 3.2 | `/tools/rent-split-calculator`: equal, by income, or by room size | P1 | M |
| 3.3 | `/tools/trip-expense-calculator`: enter who paid, see who owes whom | P1 | M |
| 3.4 | `/tools` index | P2 | S |

- Reuse `simplifyDebts` and `currencies` from `packages/shared` for 3.3. It is the app's own tested logic.
- Server-render the explanation, worked example and FAQ. Only the inputs need JavaScript.
- No sign-up to use. Put the state in the URL fragment so results can be shared without creating duplicate pages.
- After a result, link to sign-up with a `ref`. The result isn't carried into the app, so the link doesn't promise to save it.
- Build 3.1 first. Rent has more volume, but it is falling and NYT and Splitwise rank for it.

### Phase 4: use cases and guides

**Partly done.** [Later keyword research](./research/2026-12-17-topical-authority.md) changed the list.

| # | Deliverable | Status |
| --- | --- | --- |
| 4.1 | `/guides/best-bill-splitting-apps` | **Done**, from each app's own pages. Trying every app with the same trip would make it stronger. |
| 4.2 | `/compare/venmo-groups-vs-splitwise`, `/guides/is-splitwise-safe`, `/guides/roommate-agreement` | **Done** |
| 4.3 | Couples and 50/50, as part of `/guides/how-to-split-rent` | **Done** |
| 4.4 | Simplified debts, as part of `/guides/how-splitwise-works` | **Done** |
| 4.5 | Guides grouped by topic, a share image for each page, and a test that guides link to each other | **Done** |
| 4.6 | `/for/roommates`, `/for/trips`, `/for/couples` | Wait for Search Console data |
| 4.7 | `/compare/` pages for Tab vs Splitwise, Spliit, SplitPro | Wait for Search Console data |

### Phase 5: links and AI assistants

AI answers for these searches cite third-party pages, Reddit and GitHub more than product sites, so this matters as much as the content.

| # | Task | Priority | Who |
| --- | --- | --- | --- |
| 5.1 | GitHub: add "open source Splitwise alternative" to the repo description, add topics (`self-hosted`, `splitwise`, `bill-splitting`, `mcp-server`, `pwa`), put screenshots high in the README (**done**), and publish a tagged release. | P0 | Code and Parth |
| 5.2 | Directories: AlternativeTo, SaaSHub, selfhostedworld.com, osshunter.com, opensourcechoice.com, awesomeprivacy.org, opentoolshub.com. Update the opensourcealternatives.to listing. Most of these already link to both Spliit and SplitPro but not Tab. | P1 | Parth |
| 5.3 | `awesome-selfhosted`: check its current entry rules first. It is likely to need a release and some project history. | P1 | Parth |
| 5.4 | MCP directories: Glama, mcpmarket.com and the official MCP registry. Glama and mcpmarket rank on page 1 for "splitwise mcp". | P1 | Parth |
| 5.5 | Ask the authors of lists that ChatGPT cites to consider Tab: feneas.org, manawg.com, qmetrics.net. Also bestalternative.dev. Lead with the Splitwise import. | P1 | Parth |
| 5.6 | Launch posts: Show HN, r/selfhosted, r/opensource, Product Hunt. Always say you built it. Do this after Phase 2, so visitors land on good pages. | P1 | Parth |
| 5.7 | Link to Tab from the SnitchFeed and Conncord sites, once each and where it fits. The Tab footer already links to both. | P2 | Parth |

**Ignore the spam links.** About 50 casino, pharma and link-seller domains point at the site. Spliit and SplitPro have the same ones, and Google normally disregards them. Only disavow if Search Console shows a manual action. Never buy links.

## 5. Targets

These are judgement calls based on the competitor figures above, not forecasts. New pages commonly take a few months to settle.

| Measure | Now | 3 months after Phase 2 | 6 months after Phase 2 |
| --- | --- | --- | --- |
| Indexed pages on `tabit.in` | unknown | 15+ | 25+ |
| Non-brand keywords in the top 100 | 0 | 50 | 150 |
| "splitwise alternative" (US and India) | not ranked | top 30 | top 10 |
| Search clicks per month (Search Console) | check | 100 | 400 to 800 |
| Genuine linking sites | ~4 | 15 | 30 |
| ChatGPT names Tab for the open source query | no | listed somewhere it cites | yes |

Track signups by `ref` as the main number. If a page has many impressions and few clicks, rewrite its title. If it gets clicks but no signups, rewrite its offer.

**Monthly check:** Search Console queries and indexing, signups by `ref`, rankings for the Tier 1 and 2 keywords, and five fixed prompts in ChatGPT, Perplexity and Google.

## 6. Decisions

Made on 17 December 2026:

1. **Brand name: Tab, everywhere** (changed 25 December 2026; it was "Tab It" on the website and README). The domain stays `tabit.in`. "Tab" is also a receipt-splitting app at tabapp.co, which Google's AI answer recommends by name, so say what Tab does next to the name in titles and listings. "Tabit" stays in the structured data as another name.
2. **`app.tabit.in` is hidden from search.** Check in Search Console that `tabit.in` is indexed. The cost is two weak brand rankings.
3. **Splitwise import maps to placeholders.** Built.

Still open:

4. **Store apps.** App stores take several of the top results for "bill splitting app". An Android listing that wraps the PWA is the cheapest way in. Not needed for this plan, but it caps Tier 3 results.
5. **India.** Demand there for alternatives is higher than in the US. *Recommendation:* a section on the main page now. Build a dedicated page only if Tab adds UPI settlement links.

## 7. Risks

| Risk | Response |
| --- | --- |
| Competitor facts go out of date | One data file with sources and dates, checked quarterly |
| AI answers reduce clicks | Favour calculators and pages with a task to finish, and get named in the answers |
| Thin pages drag the site down | No mass-produced pages. Each must pass the Phase 2 rules |
| Trademark complaint | Use "Splitwise" only to compare, no logo, and state there is no affiliation |
| Spam signups after launch posts | `ai.addExpense` has no rate limit (gap 23). Fix it before 5.6 |

## 8. Sources and limits

- Rankings, volumes, search results, backlinks and Lighthouse: DataForSEO, 17 December 2026. Search results were US desktop, plus India for "splitwise alternative" and US mobile for "bill split calculator".
- Splitwise's 4-a-day limit, and currency conversion being Pro only (receipt splitting became free in the US and UK in October 2026): [Splitwise help centre](https://kb.splitwise.com/pro/what-is-splitwise-pro), same date.
- Not confirmed: the current Splitwise Pro price, whether its CSV export is free, Google index status, mobile performance, and UK volumes beyond the two quoted.

## 9. Positioning (25 December 2026)

**For people who share bills all year and have outgrown Splitwise's free plan.** Headline: "The free Splitwise alternative that does more".

- **Why not "no daily limit":** Tricount, Splital, Donget, Split Circle and Splitkaro all lead with it. It stays as proof, not the headline.
- **Why "Splitwise alternative":** 590 US searches a month at difficulty 0, against 4,400 at difficulty 44 for "bill splitting app".
- **Why not "does it all better":** Tab has no receipt scanning, card import, category charts, store apps or in-app payments. "Does more" is measured against Splitwise's free plan.
- **Against Tricount:** recurring bills. Its [own comparison](https://tricount.com/en-us/comparisons/tricount-vs-splitwise) says to add each one by hand.
- **Against Spliit:** Splitwise import ([still open](https://github.com/spliit-app/spliit/issues/22)) and accounts. Its recurring expenses are in beta.
- **Biggest gap:** receipts. [Splitwise made bill splitting from a photo free](https://www.splitwise.com/press/splitwise-launches-new-feature-that-takes-the-awkwardness-out-of-splitting-the-check) in the US and UK on 14 October 2026, and Donget says its scanning is free.
- **Not checked:** Reddit threads, which couldn't be read. Talk to people who left Splitwise.
