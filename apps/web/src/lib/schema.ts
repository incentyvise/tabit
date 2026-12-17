import { faqs } from "./home-content";
import { site } from "./config";

const id = (name: string) => `${site.url}/#${name}`;

const person = {
  "@type": "Person",
  name: site.creator.name,
  url: site.creator.website,
};

interface Faq {
  question: string;
  answer: string;
}

const faqPage = (items: readonly Faq[]) => ({
  "@type": "FAQPage",
  mainEntity: items.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer },
  })),
});

/** Structured data for the homepage. */
export const homeSchema = {
  "@graph": [
    {
      "@type": "WebSite",
      "@id": id("website"),
      name: site.name,
      alternateName: ["Tab", "Tabit", "tabit.in"],
      url: site.url,
      description: site.description,
      publisher: { "@id": id("organization") },
    },
    {
      "@type": "Organization",
      "@id": id("organization"),
      name: site.name,
      url: site.url,
      logo: `${site.url}/icon-192x192.png`,
      description: site.description,
      founder: person,
      sameAs: [site.githubUrl, site.creator.twitter],
    },
    {
      "@type": "SoftwareApplication",
      "@id": id("app"),
      name: site.name,
      alternateName: ["Tab", "Tabit"],
      description: site.description,
      url: site.url,
      installUrl: site.appUrl,
      image: `${site.url}/opengraph.png`,
      applicationCategory: "FinanceApplication",
      applicationSubCategory: "Expense splitting",
      operatingSystem: "Web, iOS, Android, macOS, Windows, Linux",
      isAccessibleForFree: true,
      featureList: [
        "Unlimited expenses with no daily limit",
        "No ads",
        "Group and one-on-one tabs",
        "Equal, exact amount, percentage, and share splits",
        "Multi-currency expenses with automatic conversion",
        "Recurring expenses",
        "Voice expense entry",
        "Payment reminders",
        "Placeholder friends",
        "QR code and link invites",
        "Simplified debts",
        "Spending charts",
        "Expense search",
        "Expense edit history",
        "Passwordless email sign-in",
        "Splitwise CSV import",
        "Real-time sync and push notifications",
        "MCP server for Claude, ChatGPT, and other AI apps",
        "Open source and self-hostable",
      ],
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@id": id("organization") },
    },
    {
      "@type": "SoftwareSourceCode",
      name: `${site.name} source code`,
      codeRepository: site.githubUrl,
      programmingLanguage: "TypeScript",
      targetProduct: { "@id": id("app") },
    },
    faqPage(faqs),
  ],
};

interface ArticleMeta {
  type: "BlogPosting" | "Article";
  title: string;
  description: string;
  path: string;
  image: string;
  author: string;
  published: Date;
  modified: Date;
  faqs?: readonly Faq[];
}

/** Structured data for a blog post or guide. */
export const articleSchema = (article: ArticleMeta) => {
  const url = new URL(article.path, site.url).href;
  return {
    "@graph": [
      {
        "@type": article.type,
        headline: article.title,
        description: article.description,
        url,
        mainEntityOfPage: url,
        image: new URL(article.image, site.url).href,
        datePublished: article.published.toISOString(),
        dateModified: article.modified.toISOString(),
        author:
          article.author === site.creator.name
            ? person
            : { "@type": "Person", name: article.author },
        publisher: {
          "@type": "Organization",
          "@id": id("organization"),
          name: site.name,
          url: site.url,
          logo: `${site.url}/icon-192x192.png`,
        },
      },
      ...(article.faqs?.length ? [faqPage(article.faqs)] : []),
    ],
  };
};

interface ToolMeta {
  name: string;
  description: string;
  path: string;
  faqs: readonly Faq[];
}

/** Structured data for a calculator. */
export const toolSchema = ({ name, description, path, faqs }: ToolMeta) => ({
  "@graph": [
    {
      "@type": "WebApplication",
      name,
      description,
      url: new URL(path, site.url).href,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", "@id": id("organization"), name: site.name, url: site.url },
    },
    faqPage(faqs),
  ],
});

export interface Crumb {
  name: string;
  path: string;
}

/** Structured data for a breadcrumb trail. */
export const breadcrumbSchema = (trail: Crumb[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: trail.map(({ name, path }, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name,
    item: new URL(path, site.url).href,
  })),
});
