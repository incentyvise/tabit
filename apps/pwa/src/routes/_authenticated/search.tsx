import { createFileRoute } from "@tanstack/react-router";
import { SearchPage } from "@/app/(app)/search/page";
import { prefetchFriends, prefetchTabs } from "@/src/lib/route-loaders";

export const Route = createFileRoute("/_authenticated/search")({
  loader: ({ context }) => {
    prefetchTabs(context.queryClient);
    prefetchFriends(context.queryClient);
  },
  component: SearchPage,
});
