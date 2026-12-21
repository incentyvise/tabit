import { defineCollection, reference } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { groupKeys } from "./lib/guide-groups";
import { toolKeys } from "./lib/tools";

const blog = defineCollection({
  loader: glob({ base: "./src/content/blog", pattern: "**/*.mdx" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    author: z.string().default("Parth Koshti"),
    /** Share image, as a path in public/. Left out, one is drawn from the title. */
    image: z.string().optional(),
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
    /** The answer in a few words, shown beside the name on /guides. */
    short: z.string().max(36),
    /** Answers the search in two or three sentences, right under the heading. */
    answer: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    /** Signup `ref`, so a signup can be traced to the page. */
    ref: z.string(),
    /** Section of /guides. */
    group: z.enum(groupKeys),
    /** Position in that section. The first two are also in the footer. */
    order: z.number(),
    cta: z.object({ title: z.string(), text: z.string(), button: z.string() }),
    faqs: z.array(z.object({ question: z.string(), answer: z.string() })),
    related: z.array(reference("pages")).min(3),
    /** Calculators to link to under the related guides. */
    tools: z.array(z.enum(toolKeys)).default([]),
  }),
});

/** Pages of the API documentation, at /docs/api. The reference itself is generated from OpenAPI. */
const docs = defineCollection({
  loader: glob({ base: "./src/content/docs", pattern: "**/*.mdx" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    /** Position in the sidebar. */
    order: z.number(),
    /** Sidebar group. */
    group: z.enum(["Start", "Concepts", "Guides", "More"]),
    updated: z.coerce.date(),
  }),
});

export const collections = { blog, pages, docs };
