import { type CollectionEntry, getCollection } from "astro:content";

export type Guide = CollectionEntry<"pages">;

/** Guides and comparisons, in the order /guides lists them. */
export async function getGuides(): Promise<Guide[]> {
  const guides = await getCollection("pages");
  return guides.sort((a, b) => a.data.order - b.data.order);
}

export const lastChanged = ({ data }: Guide) => data.updated ?? data.date;
