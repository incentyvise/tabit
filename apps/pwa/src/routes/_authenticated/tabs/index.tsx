import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/app/(app)/home/page";
import { prefetchFriends, prefetchTabs } from "@/src/lib/route-loaders";

export const Route = createFileRoute("/_authenticated/tabs/")({
  loader: ({ context }) => {
    prefetchTabs(context.queryClient);
    prefetchFriends(context.queryClient);
  },
  component: HomePage,
});
