import { type CollectionEntry, getCollection } from "astro:content";
import { groupKeys, guideGroups } from "./guide-groups";

export type Guide = CollectionEntry<"pages">;

/** Guides and comparisons, in the order /guides lists them. */
export async function getGuides(): Promise<Guide[]> {
  const guides = await getCollection("pages");
  return guides.sort(
    (a, b) =>
      groupKeys.indexOf(a.data.group) - groupKeys.indexOf(b.data.group) || a.data.order - b.data.order,
  );
}

/** The same guides, by section. */
export async function getGuideGroups() {
  const guides = await getGuides();
  return groupKeys.map((key) => ({
    key,
    title: guideGroups[key],
    guides: guides.filter(({ data }) => data.group === key),
  }));
}

export const guideLink = ({ id, data }: Guide) => ({
  path: `/${id}`,
  name: data.name,
  short: data.short,
  description: data.description,
});

export const lastChanged = ({ data }: Guide) => data.updated ?? data.date;
