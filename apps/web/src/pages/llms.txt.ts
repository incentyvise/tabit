import type { APIRoute } from "astro";
import { getPosts } from "@/lib/blog";
import { site } from "@/lib/config";
import { docPath, getDocs, referencePath } from "@/lib/docs";
import { getGuideGroups } from "@/lib/guides";
import { allTools } from "@/lib/tools";

// Summary of the site for AI assistants. The lists of pages fill themselves in.

const about = `# Tab

> Tab is a free, open source expense splitting app and Splitwise alternative. Split bills with roommates, trips, couples, and friend groups with no expense limits, no ads, and no paid tier. Use the free hosted version at https://tabit.in or self-host it from GitHub.

## Key facts

- Price: free forever. No premium plan, no trial, no credit card. The hosted version is funded by optional donations.
- Limits: none. Unlimited expenses, tabs, and friends. No daily expense cap or cooldown timer.
- Ads: none.
- Open source: full source code at https://github.com/incentyvise/tabit. Self-hostable, so expense data can stay on your own server.
- Platforms: web app that installs as a progressive web app (PWA) on iPhone, Android, macOS, Windows, and Linux.
- Migration: imports Splitwise CSV exports, so existing expense history carries over. Friends who have not signed up can be added as placeholders during the import.
- Data export: free and unlimited. Users can download all their data (every tab, expense, payment, recurring expense and edit history) as a ZIP with a complete JSON file and a Splitwise-format CSV per tab, or one tab as a CSV. The CSVs import back into Tab or other apps that read Splitwise files.
- How it works, step by step: https://tabit.in/guides/how-tab-works
- Does not do: receipt scanning, card import, or sending money. People pay each other elsewhere and record it.
- Not the same product as the receipt-splitting app at tabapp.co.
- Creator: Parth Koshti (https://parthkoshti.com).

## Features

- Group tabs and one-on-one tabs with running balances of who owes whom
- Split equally, by exact amounts, by percentages, or by shares
- Multi-currency: each tab has a home currency; expenses and settlements can be recorded in any currency and are converted at the rate for the transaction date
- Recurring expenses (weekly, monthly, or chosen weekdays), with pause and resume
- Voice expense entry: say "Alex paid 30 for pizza in Roomies" and the expense is created
- Payment reminders on one-on-one tabs with a selectable tone
- Placeholder friends for people who haven't signed up yet, mergeable into their real account later
- QR code and link invites
- Real-time sync and push notifications
- Simplified debts: the fewest payments needed to settle a group
- Search a tab's expenses by description
- Spending charts for each tab, by payer and time range
- Full edit history on every expense, and deleted expenses can be restored
- Emoji reactions on expenses
- Passwordless sign-in with a one-time email code

## MCP server (use Tab from AI apps)

- Address: https://app.tabit.in/api/mcp (remote server, OAuth sign-in with a Tab account, free)
- Works with MCP clients such as Claude, Claude Code, ChatGPT, Cursor, and VS Code. Some AI apps limit custom connectors by plan.
- Can add, edit, and delete expenses (up to 50 added at once), total spending by month, person, or category, show who should pay whom, record payments, manage tabs and recurring expenses, and send payment reminders.
- Flags likely duplicate expenses before adding them.
- Changes are labelled with the app's name and notify the people involved. Access can be removed from the profile page at any time.
- Claude Code: claude mcp add --transport http tab https://app.tabit.in/api/mcp

## Tab vs Splitwise

- As of December 2026, Splitwise's free plan limits you to 4 expenses per day and shows ads; automatic currency conversion, expense search, and spending charts require Splitwise Pro (about $40/year in the US). Receipt splitting is free in the US and UK since October 2026 and needs Pro elsewhere.
- Tab gives everyone unlimited expenses, currency conversion, spending charts, and search for free with no ads. It does not have receipt scanning. It is open source and self-hostable, which Splitwise is not.
- Tricount and Spliit are also free with no ads and no daily limit. Tricount suits trips but recurring bills are added by hand. Spliit needs no account but has no Splitwise import, and its recurring expenses are in beta. Tab suits people who share bills all year.`;

const link = (name: string, path: string, description?: string) =>
  `- [${name}](${new URL(path, site.url).href})${description ? `: ${description}` : ""}`;

const section = (title: string, lines: string[]) => [`## ${title}`, "", ...lines, ""].join("\n");

export const GET: APIRoute = async () => {
  const groups = await getGuideGroups();
  const posts = await getPosts();
  const docs = await getDocs();
  const body = [
    `${about}\n`,
    section("Free calculators (no sign-up)", allTools.map(({ name, path, description }) => link(name, path, description))),
    ...groups.map(({ title, guides }) =>
      section(title, guides.map(({ id, data }) => link(data.name, `/${id}`, data.description))),
    ),
    section("API documentation (REST API, OpenAPI 3.1, OAuth, webhooks)", [
      ...docs.map(({ id, data }) => link(data.title, docPath(id), data.description)),
      link("API reference", referencePath, "Every endpoint with examples"),
      link("OpenAPI document", "/docs/api/openapi.json", "Machine-readable contract for code generators"),
    ]),
    section("Blog", posts.map(({ id, data }) => link(data.title, `/blog/${id}`, data.description))),
    section("Links", [
      link("Home", "/"),
      link("Open the app", site.appUrl),
      link("All guides", "/guides"),
      link("What's new", "/changelog", "New features and fixes, newest first"),
      link("Support the project", "/support"),
      link("Source code", site.githubUrl),
    ]),
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
