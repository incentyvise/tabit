import { createFileRoute } from "@tanstack/react-router";
import { prefetchTab } from "@/src/lib/route-loaders";
import { TabSearchPage } from "@/app/(app)/tabs/[tabId]/search/page";

export const Route = createFileRoute("/_authenticated/tabs/$tabId/search")({
  loader: ({ context, params }) => prefetchTab(context.queryClient, params.tabId),
  component: TabSearchPage,
});
