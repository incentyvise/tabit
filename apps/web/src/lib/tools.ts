export interface Tool {
  path: string;
  name: string;
  /** What it does in a few words, shown beside the name on /guides. */
  short: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  /** Signup `ref`. */
  ref: string;
  /** ISO date the page last changed, for the sitemap. */
  updated: string;
  faqs: { question: string; answer: string }[];
}

export const tools = {
  bill: {
    path: "/tools/bill-split-calculator",
    name: "Bill split calculator",
    short: "By item, with tax and tip",
    title: "Bill Split Calculator: By Item, With Tax and Tip | Tab It",
    description: "Split a restaurant bill equally or by what each person had. Tax, tip and discount are shared fairly. Free, with no sign-up.",
    heading: "Bill split calculator",
    intro: "Split a bill equally, or by what each person had. Tax, tip and any discount are shared in proportion, and the shares always add up to the total.",
    ref: "calc-bill",
    updated: "2026-12-17",
    faqs: [
      {
        question: "Should you tip on the amount before or after tax?",
        answer: "Either is fine, but before tax is the usual advice in the US, and it's what this calculator does. On a $120 bill with $9.60 tax, a 20% tip is $24 before tax and $25.92 after.",
      },
      {
        question: "How do you split a bill when people ordered different things?",
        answer: "Add up what each person had, counting an equal part of anything shared. Then give each person the same percentage of the tax and tip as their percentage of the food. Choose Split by item and the calculator does this for you.",
      },
      {
        question: "What happens to the odd cent?",
        answer: "It goes to one person rather than disappearing. A $100 bill between three is $33.34, $33.33 and $33.33.",
      },
      {
        question: "Is my bill saved anywhere?",
        answer: "No. The sums run in your browser. If you copy a link, the details are in the part of the link after the #, which browsers don't send to our server. Anyone you give the link to can see them.",
      },
    ],
  },
  rent: {
    path: "/tools/rent-split-calculator",
    name: "Rent split calculator",
    short: "By income or room size",
    title: "Rent Split Calculator: By Income or Room Size | Tab It",
    description: "Work out a fair rent split by income, by bedroom size, or equally. See each person's share and percentage. Free, with no sign-up.",
    heading: "Rent split calculator",
    intro: "Divide rent by income, by bedroom size, or equally. Try all three, because the gap between them is usually what you need to talk about.",
    ref: "calc-rent",
    updated: "2026-12-17",
    faqs: [
      {
        question: "How do you split rent based on income?",
        answer: "Add everyone's income together, then divide each person's income by that total. That's their percentage of the rent. If one person earns 6,000 and the other 4,000, they pay 60% and 40%.",
      },
      {
        question: "Should income be before or after tax?",
        answer: "After tax is closer to what people can spend. Before tax is easier to compare. What matters is using the same one for everyone.",
      },
      {
        question: "How much more should the bigger bedroom cost?",
        answer: "Split the shared space equally and charge for bedrooms by size. In a 900 square foot home at $2,400, a 180 square foot room comes to $1,280 and a 120 square foot room to $1,120.",
      },
      {
        question: "How do you split rent with a couple in one room?",
        answer: "There's no single rule. A common middle ground is to charge the bedroom once, and split the shared space by person instead of by room, since two people use the kitchen and bathroom.",
      },
    ],
  },
  trip: {
    path: "/tools/trip-expense-calculator",
    name: "Trip expense calculator",
    short: "Who owes whom",
    title: "Trip Expense Calculator: Who Owes Whom | Tab It",
    description: "Add who paid for what on a group trip and see who owes whom, in the fewest payments we can find. Free, with no sign-up.",
    heading: "Trip expense calculator",
    intro: "Add what each person paid for and who it was for. You get everyone's balance and a short list of payments that settles the trip.",
    ref: "calc-trip",
    updated: "2026-12-17",
    faqs: [
      {
        question: "How do you work out who owes whom after a trip?",
        answer: "For each person, take what they paid and subtract their share of the costs. A positive number means they get money back, and a negative one means they owe. Then people who owe pay people who are owed.",
      },
      {
        question: "Does everyone have to pay everyone?",
        answer: "No. Only the final balances matter, so a group of four never needs more than three payments. The calculator pairs the biggest debt with the biggest credit until everyone is even.",
      },
      {
        question: "What if someone missed part of the trip?",
        answer: "Tap their name under an expense to leave them out of it. Everyone else splits that cost.",
      },
      {
        question: "Can I mix currencies?",
        answer: "Not here. Convert each cost to one currency before you enter it. Tab It, the app, does that for you using the exchange rate on the day of each expense.",
      },
    ],
  },
} satisfies Record<string, Tool>;

export type ToolKey = keyof typeof tools;
export const toolKeys = Object.keys(tools) as [ToolKey, ...ToolKey[]];
export const allTools: Tool[] = Object.values(tools);
