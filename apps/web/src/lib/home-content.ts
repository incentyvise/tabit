// Homepage copy. The FAQ is also used for FAQPage structured data.

export const faqs = [
  {
    question: "What is Tab It?",
    answer:
      "Tab It is a free, open source app for splitting expenses with friends, roommates, partners, and travel groups. You add shared expenses, Tab It keeps a running balance of who owes whom, and you settle up when you're ready. It runs in the browser and installs on iPhone, Android, and desktop as a progressive web app.",
  },
  {
    question: "Is Tab It a good Splitwise alternative?",
    answer:
      "Yes. Tab It covers what most people use Splitwise for: group and one-on-one tabs, equal or uneven splits, multiple currencies, recurring bills, and settling up. The difference is that everything is free with no daily expense limit, no ads, and no paid tier, and the code is open source so you can self-host it.",
  },
  {
    question: "Is Tab It really free? What's the catch?",
    answer:
      "There is no catch and no premium plan. The hosted version at tabit.in is free forever and funded by optional donations. Running it costs very little, and keeping it free is the whole point of the project.",
  },
  {
    question: "Is there a limit on how many expenses I can add?",
    answer:
      "No. Add as many expenses, tabs, and friends as you want. There is no daily cap, no cooldown timer, and no feature locked behind an upgrade.",
  },
  {
    question: "Can I import my data from Splitwise?",
    answer:
      "Yes. Export your expenses from Splitwise as a CSV file and import it into Tab It. Your history comes with you, and friends who haven't signed up yet can be added as placeholders, so nobody has to join first.",
  },
  {
    question: "Is Tab It open source? Can I self-host it?",
    answer:
      "Yes. The full source code is on GitHub. You can read it, audit it, contribute to it, or run your own instance on your own server so your expense data never leaves your infrastructure.",
  },
  {
    question: "Can I use Tab It with Claude, ChatGPT, or Cursor?",
    answer:
      "Yes. Tab It has its own MCP server, the standard way to connect an AI app to another service. Add https://api.tabit.in/mcp as a custom connector and sign in. You can then add expenses, check balances, total your spending, record payments, and send reminders by asking. It's free, like the rest of Tab It, though your AI app may limit connectors on some plans.",
  },
  {
    question: "What can a connected AI app see and change?",
    answer:
      "Only what you approve when you connect it: reading your tabs, friends, balances, expenses, and payments, and making changes to them for you. What it reads is sent to that app and its AI provider. Its changes are labelled with the app's name, and the people involved are notified. You can disconnect it from your profile at any time.",
  },
  {
    question: "Does Tab It support multiple currencies?",
    answer:
      "Yes. Each tab has a home currency, and every expense or settlement can be recorded in the currency you actually paid in. Tab It converts it using the exchange rate for that transaction's date, which makes it useful for trips abroad.",
  },
  {
    question: "Does Tab It work on iPhone and Android?",
    answer:
      "Yes. Tab It is a progressive web app, so you can install it to your home screen on iPhone, Android, Mac, Windows, or Linux straight from the browser. It supports push notifications and stays in sync across devices.",
  },
  {
    question: "Do my friends need an account before I can split with them?",
    answer:
      "No. Add them as a placeholder friend on a group tab and start splitting right away. When they sign up, merge the placeholder into their account in one step and their history moves over.",
  },
] as const;

export type ComparisonValue = boolean | string;

export const comparisonRows: {
  feature: string;
  tab: ComparisonValue;
  splitwiseFree: ComparisonValue;
  splitwisePro: ComparisonValue;
}[] = [
  {
    feature: "Unlimited expenses",
    tab: true,
    splitwiseFree: "4 a day",
    splitwisePro: true,
  },
  { feature: "No ads", tab: true, splitwiseFree: false, splitwisePro: true },
  {
    feature: "Automatic currency conversion",
    tab: true,
    splitwiseFree: false,
    splitwisePro: true,
  },
  {
    feature: "Search expenses",
    tab: true,
    splitwiseFree: false,
    splitwisePro: true,
  },
  {
    feature: "Spending charts",
    tab: true,
    splitwiseFree: false,
    splitwisePro: true,
  },
  {
    feature: "Simplified debts",
    tab: true,
    splitwiseFree: true,
    splitwisePro: true,
  },
  {
    feature: "Recurring expenses",
    tab: true,
    splitwiseFree: true,
    splitwisePro: true,
  },
  {
    feature: "Open source",
    tab: true,
    splitwiseFree: false,
    splitwisePro: false,
  },
  {
    feature: "Self-hostable",
    tab: true,
    splitwiseFree: false,
    splitwisePro: false,
  },
  {
    feature: "Price",
    tab: "Free forever",
    splitwiseFree: "Free",
    splitwisePro: "About $40/year",
  },
];

export const importSteps = [
  {
    title: "Export from Splitwise",
    description: "Download your group's expenses as a CSV file.",
  },
  {
    title: "Upload it to a Tab It group",
    description:
      "Match each person to a friend, or add them as a placeholder. Nobody has to sign up first.",
  },
  {
    title: "Check the preview and import",
    description:
      "See every expense, any duplicates, and each person's balance before anything is saved.",
  },
] as const;

export const featureGroups = [
  {
    title: "Adding expenses",
    features: [
      {
        title: "Any split",
        description: "Equal, exact amounts, percentages, or shares.",
      },
      {
        title: "Any currency",
        description:
          "Pay in euros, settle in dollars. Converted at that day's rate.",
      },
      {
        title: "Recurring bills",
        description:
          "Rent and subscriptions post themselves, weekly, monthly, or on days you choose.",
      },
      {
        title: "Groups and pairs",
        description: "A tab for the flat or the trip, or one-on-one with a friend.",
      },
    ],
  },
  {
    title: "Keeping it fair",
    features: [
      {
        title: "Simplified debts",
        description: "The fewest payments that settle the whole group.",
      },
      {
        title: "Payment reminders",
        description: "Nudge a friend who owes you. You pick the tone.",
      },
      {
        title: "Spending charts",
        description: "See how much a tab has spent, and who paid for it.",
      },
      {
        title: "Search",
        description: "Find that dinner from March by name.",
      },
      {
        title: "Edit history",
        description:
          "See who changed an expense, and when. Restore one that was deleted by mistake.",
      },
    ],
  },
  {
    title: "Getting people in",
    features: [
      {
        title: "Placeholder friends",
        description:
          "Split with someone before they join, then merge them into their account in one step.",
      },
      {
        title: "Links and QR codes",
        description: "Share one to add a friend or bring people into a group.",
      },
      {
        title: "No passwords",
        description: "Sign in with a code sent to your email.",
      },
      {
        title: "Every device",
        description:
          "Install on iPhone, Android, or desktop from the browser, with push notifications.",
      },
    ],
  },
] as const;
