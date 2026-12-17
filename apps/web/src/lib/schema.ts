import { faqs } from "./home-content";
import { site } from "./config";

const id = (name: string) => `${site.url}/#${name}`;

const person = {
  "@type": "Person",
  name: site.creator.name,
  url: site.creator.website,
};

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
    {
      "@type": "FAQPage",
      mainEntity: faqs.map(({ question, answer }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    },
  ],
};

interface PostMeta {
  title: string;
  description: string;
  url: string;
  image: string;
  author: string;
  published: Date;
  modified: Date;
}

/** Structured data for a blog post. */
export const postSchema = (post: PostMeta) => ({
  "@graph": [
    {
      "@type": "BlogPosting",
      headline: post.title,
      description: post.description,
      url: post.url,
      mainEntityOfPage: post.url,
      image: new URL(post.image, site.url).href,
      datePublished: post.published.toISOString(),
      dateModified: post.modified.toISOString(),
      author:
        post.author === site.creator.name
          ? person
          : { "@type": "Person", name: post.author },
      publisher: {
        "@type": "Organization",
        "@id": id("organization"),
        name: site.name,
        url: site.url,
        logo: `${site.url}/icon-192x192.png`,
      },
    },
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
