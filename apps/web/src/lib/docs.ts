import { type CollectionEntry, getCollection } from "astro:content";

export type Doc = CollectionEntry<"docs">;

export const docsHome = "/docs/api";
export const referencePath = "/docs/api/reference";

/** The page with this id lives at /docs/api, the rest at /docs/api/<id>. */
export const docPath = (id: string) => (id === "overview" ? docsHome : `${docsHome}/${id}`);

const groupOrder = ["Start", "Concepts", "Guides", "More"] as const;

export async function getDocs(): Promise<Doc[]> {
  const docs = await getCollection("docs");
  return docs.sort(
    (a, b) => groupOrder.indexOf(a.data.group) - groupOrder.indexOf(b.data.group) || a.data.order - b.data.order,
  );
}

/** Sidebar entries by group, with the generated reference after the concepts. */
export async function getDocGroups() {
  const docs = await getDocs();
  return groupOrder.map((title) => ({
    title,
    items: docs.filter((d) => d.data.group === title).map((d) => ({ name: d.data.title, path: docPath(d.id), id: d.id })),
  }));
}
