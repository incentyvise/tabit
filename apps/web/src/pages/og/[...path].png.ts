import type { APIRoute, InferGetStaticPropsType } from "astro";
import { getPosts } from "@/lib/blog";
import { guideGroups } from "@/lib/guide-groups";
import { getGuides } from "@/lib/guides";
import { drawCard } from "@/lib/og";
import { allTools } from "@/lib/tools";

/** One share image per page, drawn from its heading. Pages link to theirs with ogPath(). */
export async function getStaticPaths() {
  const cards = [
    { path: "/guides", title: "Guides to splitting bills", label: "Guides" },
    { path: "/tools", title: "Free calculators for bills, rent and trips", label: "Tools" },
    { path: "/changelog", title: "What's new in Tab", label: "Changelog" },
    ...(await getGuides()).map(({ id, data }) => ({
      path: `/${id}`,
      title: data.heading,
      label: guideGroups[data.group],
    })),
    ...allTools.map(({ path, heading }) => ({ path, title: heading, label: "Free, no sign-up" })),
    ...(await getPosts())
      .filter(({ data }) => !data.image)
      .map(({ id, data }) => ({ path: `/blog/${id}`, title: data.title, label: "Blog" })),
  ];
  return cards.map(({ path, ...card }) => ({ params: { path: path.slice(1) }, props: card }));
}

type Props = InferGetStaticPropsType<typeof getStaticPaths>;

export const GET: APIRoute<Props> = async ({ props }) =>
  new Response(new Uint8Array(await drawCard(props)), { headers: { "Content-Type": "image/png" } });
