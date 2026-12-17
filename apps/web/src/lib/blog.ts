import { getCollection } from "astro:content";

/** Blog posts, newest first. */
export async function getPosts() {
  const posts = await getCollection("blog");
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

const longDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export const formatDate = (date: Date) => longDate.format(date);
export const isoDate = (date: Date) => date.toISOString().slice(0, 10);
