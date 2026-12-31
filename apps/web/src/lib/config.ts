export const site = {
  name: "Tab",
  url: "https://tabit.in",
  appUrl: "https://app.tabit.in",
  mcpUrl: "https://app.tabit.in/api/mcp",
  githubUrl: "https://github.com/incentyvise/tabit",
  description:
    "Tab is a free, open source expense splitting app and Splitwise alternative. Split bills with roommates, trips, couples, and friends with no expense limits, no ads, and no paid tier.",
  donate: [
    { name: "PayPal", url: "https://paypal.me/parthkoshti" },
    { name: "Venmo", url: "https://venmo.com/pVader" },
  ],
  creator: {
    name: "Parth Koshti",
    website: "https://parthkoshti.com",
    twitter: "https://x.com/itsparthvader",
    otherProjects: [
      { name: "SnitchFeed", url: "https://snitchfeed.com" },
      { name: "Conncord", url: "https://conncord.com" },
    ],
  },
} as const;

/** App signup link. `ref` shows which part of the site a signup came from. */
export const signupUrl = (ref: string) => `${site.appUrl}/signup?ref=${ref}`;

/** Shown on /privacy. Update it whenever what the policy says changes. */
export const privacyUpdated = "2026-12-31";
