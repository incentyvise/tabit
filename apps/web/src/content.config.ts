import { defineCollection, reference } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const blog = defineCollection({
  loader: glob({ base: "./src/content/blog", pattern: "**/*.mdx" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    author: z.string().default("Parth Koshti"),
    /** Share image, as a path in public/. */
    image: z.string().default("/opengraph.png"),
    /** Optional figures from the post, shown as a bill beside its title. */
    bill: z
      .object({
        title: z.string(),
        rows: z.array(z.object({ label: z.string(), value: z.string() })),
        total: z.object({ label: z.string(), value: z.string() }),
      })
      .optional(),
  }),
});

/** Guides and comparisons. The file's path is the page's URL. */
const pages = defineCollection({
  loader: glob({ base: "./src/content/pages", pattern: "**/*.mdx" }),
  schema: z.object({
    /** Full <title>. */
    title: z.string(),
    description: z.string(),
    heading: z.string(),
    /** Short name for breadcrumbs, links, and lists. */
    name: z.string(),
    /** Answers the search in two or three sentences, right under the heading. */
    answer: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    /** Signup `ref`, so a signup can be traced to the page. */
    ref: z.string(),
    /** Position on /guides. */
    order: z.number(),
    cta: z.object({ title: z.string(), text: z.string(), button: z.string() }),
    faqs: z.array(z.object({ question: z.string(), answer: z.string() })),
    related: z.array(reference("pages")).min(3),
  }),
});

export const collections = { blog, pages };
