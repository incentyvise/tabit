export const site = {
  name: "Tab It",
  url: "https://tabit.in",
  appUrl: "https://app.tabit.in",
  mcpUrl: "https://api.tabit.in/mcp",
  githubUrl: "https://github.com/incentyvise/tabit",
  description:
    "Tab It is a free, open source expense splitting app and Splitwise alternative. Split bills with roommates, trips, couples, and friends with no expense limits, no ads, and no paid tier.",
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
