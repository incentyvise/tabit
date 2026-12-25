// What each app offers. Every comparison table on the site reads from here, so a
// change is one edit. Recheck every quarter, and move `checkedAt` when you do.

/** true: yes. false: no. Text: a qualified yes. Left out: the app's own pages don't say. */
export type Fact = boolean | string;

export const featureLabels = {
  unlimited: "Unlimited expenses",
  noAds: "No ads",
  conversion: "Automatic currency conversion",
  search: "Search expenses",
  charts: "Spending charts",
  simplify: "Simplified debts",
  recurring: "Recurring expenses",
  receiptScan: "Receipt scanning",
  splitwiseImport: "Imports Splitwise expenses",
  noAccount: "Works without an account",
  storeApps: "App store apps",
  openSource: "Open source",
  selfHost: "Self-hostable",
  licence: "Licence",
  hosted: "Hosted version",
  unevenSplits: "Uneven splits",
  paysInApp: "Sends the money too",
  abroad: "Works outside the US",
  price: "Price",
} as const;

export type Feature = keyof typeof featureLabels;

interface App {
  name: string;
  /** ISO date the facts were last checked against `sources`. */
  checkedAt: string;
  sources: { label: string; url: string }[];
  facts: Partial<Record<Feature, Fact>>;
}

const CHECKED = "2026-12-17";

const splitwiseSources = [
  { label: "Splitwise help centre", url: "https://kb.splitwise.com/pro/what-is-splitwise-pro" },
  {
    label: "Splitwise on receipt splitting",
    url: "https://www.splitwise.com/press/splitwise-launches-new-feature-that-takes-the-awkwardness-out-of-splitting-the-check",
  },
  { label: "Splitwise on the App Store", url: "https://apps.apple.com/us/app/splitwise/id458023433" },
];

const apps = {
  tabit: {
    name: "Tab",
    checkedAt: CHECKED,
    sources: [],
    facts: {
      unevenSplits: true,
      paysInApp: false,
      abroad: true,
      unlimited: true,
      noAds: true,
      conversion: true,
      search: true,
      charts: true,
      simplify: true,
      recurring: true,
      receiptScan: false,
      splitwiseImport: true,
      noAccount: false,
      storeApps: "Installs from browser",
      openSource: true,
      selfHost: true,
      licence: "AGPL-3.0",
      hosted: true,
      price: "Free forever",
    },
  },
  splitwiseFree: {
    name: "Splitwise free",
    checkedAt: CHECKED,
    sources: splitwiseSources,
    facts: {
      unevenSplits: true,
      paysInApp: "US, UK and parts of the EU",
      abroad: true,
      unlimited: "4 a day",
      noAds: false,
      conversion: false,
      search: false,
      charts: false,
      simplify: true,
      recurring: true,
      receiptScan: "US and UK",
      noAccount: false,
      storeApps: true,
      openSource: false,
      selfHost: false,
      price: "Free",
    },
  },
  splitwisePro: {
    name: "Splitwise Pro",
    checkedAt: CHECKED,
    sources: splitwiseSources,
    facts: {
      unlimited: true,
      noAds: true,
      conversion: true,
      search: true,
      charts: true,
      simplify: true,
      recurring: true,
      receiptScan: true,
      noAccount: false,
      storeApps: true,
      openSource: false,
      selfHost: false,
      price: "About $40/year",
    },
  },
  tricount: {
    name: "Tricount",
    checkedAt: CHECKED,
    sources: [
      { label: "Tricount's comparison page", url: "https://tricount.com/en-us/comparisons/tricount-vs-splitwise" },
      { label: "Tricount on the App Store", url: "https://apps.apple.com/us/app/tricount-split-settle-bills/id349866256" },
    ],
    facts: {
      unlimited: true,
      noAds: true,
      conversion: true,
      recurring: "Added by hand",
      splitwiseImport: true,
      storeApps: true,
      openSource: false,
      selfHost: false,
      price: "Free",
    },
  },
  venmoGroups: {
    name: "Venmo Groups",
    checkedAt: CHECKED,
    sources: [
      { label: "Venmo on setting up a group", url: "https://help.venmo.com/cs/articles/setting-up-a-group-vhel106" },
      { label: "Venmo on using it abroad", url: "https://help.venmo.com/cs/articles/accessing-venmo-while-abroad-vhel130" },
      { label: "Venmo on group expenses", url: "https://help.venmo.com/cs/articles/managing-expenses-for-venmo-groups-vhel173" },
    ],
    facts: {
      unevenSplits: "By amount",
      simplify: true,
      paysInApp: true,
      abroad: false,
      noAccount: false,
      storeApps: true,
    },
  },
  splid: {
    name: "Splid",
    checkedAt: CHECKED,
    sources: [
      { label: "Splid", url: "https://splid.app/english" },
      { label: "Splid on the App Store", url: "https://apps.apple.com/us/app/splid-split-group-bills/id991473495" },
    ],
    facts: {
      unevenSplits: true,
      conversion: true,
      simplify: true,
      noAccount: true,
      storeApps: true,
      price: "Free, Excel export is paid",
    },
  },
  settleUp: {
    name: "Settle Up",
    checkedAt: CHECKED,
    sources: [
      { label: "Settle Up", url: "https://settleup.io/" },
      { label: "Settle Up on the App Store", url: "https://apps.apple.com/us/app/settle-up-group-expenses/id737534985" },
    ],
    facts: {
      unevenSplits: true,
      noAds: "Paid",
      conversion: true,
      charts: "Paid",
      simplify: true,
      recurring: "Paid",
      noAccount: "To view",
      storeApps: true,
      price: "Free, with a paid plan",
    },
  },
  spliit: {
    name: "Spliit",
    checkedAt: CHECKED,
    sources: [
      { label: "Spliit", url: "https://spliit.app/" },
      { label: "Spliit on GitHub", url: "https://github.com/spliit-app/spliit" },
    ],
    facts: {
      unlimited: true,
      noAds: true,
      search: true,
      simplify: true,
      recurring: "Beta",
      receiptScan: "Beta",
      splitwiseImport: false,
      noAccount: true,
      storeApps: "iPhone",
      openSource: true,
      selfHost: true,
      licence: "MIT",
      hosted: true,
      price: "Free",
    },
  },
  spliitCloud: {
    name: "Spliit Cloud",
    checkedAt: "2026-12-25",
    sources: [{ label: "Spliit Cloud on GitHub", url: "https://github.com/antonio-ivanovski/spliit-cloud" }],
    facts: {
      recurring: true,
      splitwiseImport: true,
      noAccount: "Anonymous account",
      openSource: true,
      selfHost: true,
      licence: "MIT",
      hosted: true,
    },
  },
  splitpro: {
    name: "SplitPro",
    checkedAt: CHECKED,
    sources: [{ label: "SplitPro on GitHub", url: "https://github.com/oss-apps/split-pro" }],
    facts: {
      conversion: true,
      simplify: true,
      recurring: true,
      splitwiseImport: "Friends and groups only",
      noAccount: false,
      openSource: true,
      selfHost: true,
      licence: "MIT",
      hosted: true,
    },
  },
  ihatemoney: {
    name: "IHateMoney",
    checkedAt: CHECKED,
    sources: [{ label: "IHateMoney on GitHub", url: "https://github.com/spiral-project/ihatemoney" }],
    facts: {
      noAccount: true,
      openSource: true,
      selfHost: true,
      licence: "BSD-style",
      hosted: true,
    },
  },
  cospend: {
    name: "Cospend",
    checkedAt: CHECKED,
    sources: [{ label: "Cospend on GitHub", url: "https://github.com/julien-nc/cospend-nc" }],
    facts: {
      simplify: true,
      recurring: true,
      splitwiseImport: true,
      noAccount: "With a public link",
      openSource: true,
      selfHost: "Inside Nextcloud",
      licence: "AGPL-3.0",
      hosted: false,
    },
  },
} satisfies Record<string, App>;

export type AppKey = keyof typeof apps;
export const competitors: Record<AppKey, App> = apps;
