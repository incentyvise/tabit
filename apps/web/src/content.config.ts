import { defineCollection } from "astro:content";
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

export const collections = { blog };
